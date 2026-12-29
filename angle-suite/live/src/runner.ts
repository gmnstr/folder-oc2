// Safety: orchestrates live (paid) or fake (no-network) suite runs only when invoked with --apply.
// Reads manifest/prompts/scoring/fixtures as frozen inputs; writes only under --out.

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { Budget, sizedCapsErrors, validateCaps } from "./budget"
import { assertLivePreconditions, biliRecipe, buildCleanEnv, effectiveBiliCompress, loadBaselineConstants, resolveProviderCredential, type CleanEnvPlan } from "./config"
import { materializeFixture, preflightFixtureBuild } from "./fixture"
import { DEFAULT_SCRATCH_ROOT, validateScratchRoot } from "../../src/scratch"
import { runFakeAdapter } from "./fake"
import { runLiveAdapter } from "./live"
import { extractShorteningEvidence } from "./shortening"
import { extractWaitingEvidence } from "./waiting"
import { loadFactsForTask, loadManifest, loadProbesForTask, loadScoringForTask } from "./manifest"
import { computeRunMetrics } from "./metrics"
import { buildSchedule, checkInterleaving, parseRepeats, scheduleIdForEntry } from "./schedule"
import type { Arm, ManifestDoc, MetaDoc, RawLiveRun, ResolvedCaps, RunMetrics, ScheduleDoc } from "./types"
import { ANGLE_IDS, ARMS } from "./types"
import { ensureDir, nowIso, sha256Hex, shortId, writeJsonSync, writeTextSync } from "./util"

// Phase 4 item 11: run ids become path components under runs/ and work/;
// task/arm strings come from the manifest, so strip anything that could
// escape those directories or collide across filesystems.
export function sanitiseRunId(value: string): string {
  const cleaned = value
    .replace(/\.{2,}/g, ".")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
  return cleaned.length > 0 ? cleaned : "run"
}

export interface RunnerOptions {
  suiteDir: string
  outDir: string
  scratchRoot?: string
  manifestPath?: string | null
  pricesPath?: string | null
  model?: string | null
  tasks?: string[]
  arms?: Arm[]
  repeats?: number
  allowFewerRepeats?: boolean
  seed?: string | null
  caps: ResolvedCaps
  mode: "fake" | "live"
  opencodeBin?: string | null
  folderPlugin?: string | null
  folderDaemon?: string | null
  folderSettingsPath?: string | null
  folderFrozenPlugin?: string | null
  folderFrozenDaemon?: string | null
  fakeQuotaAtOrderIndex?: number | null
  biliPlugin?: string | null
  biliDist?: string | null
  biliSettingsPath?: string | null
  runtimeManifestPath?: string | null
  credentialSource?: "db" | "env" | "none"
  credentialDbPath?: string | null
  parentEnv?: Record<string, string | undefined>
  taskTimeoutMs?: number
  startupTimeoutMs?: number
}

export interface RunnerResult {
  meta: MetaDoc
  schedule: ScheduleDoc
  metrics: RunMetrics[]
  stopReport: MetaDoc["stop_report"]
  runIds: string[]
}

const DEFAULT_OPENCODE = "/app/dist/opencode-linux-x64/bin/opencode"
const DEFAULT_FOLDER_DAEMON = "/tmp/work/angle-runtime/bin/folder-oc2d"
const DEFAULT_BILI_PLUGIN = "/tmp/work/angle-runtime/bin/bili-plugin"
const DEFAULT_FOLDER_PROFILE = "/tmp/work/angle-runtime/bin/profiles/default.json"
const DEFAULT_RUNTIME_MANIFEST = "/tmp/work/angle-runtime/local-manifest.json"
const DEFAULT_CREDENTIAL_DB = "/mnt/vault/system/opencode/local/share/opencode/opencode.db"
const BILI_PORTS = [18787, 18431, 18432]

export function resolveDefaults(suiteDir: string, workspaceDir: string): { folderPlugin: string; folderDaemon: string; folderFrozenPlugin: string; folderFrozenDaemon: string; biliPlugin: string; opencode: string } {
  const pluginCandidates = [
    join(workspaceDir, "plugin"),
    join(suiteDir, "plugin"),
    join(workspaceDir, "angle-suite", "plugin"),
  ]
  const folderPlugin = pluginCandidates.find((p) => existsSync(p)) ?? join(workspaceDir, "plugin")
  const folderDaemon = existsSync(DEFAULT_FOLDER_DAEMON) ? DEFAULT_FOLDER_DAEMON : join(workspaceDir, "project/target/release/folder-oc2d")
  const biliPlugin = existsSync(DEFAULT_BILI_PLUGIN) ? DEFAULT_BILI_PLUGIN : join(workspaceDir, "..", "billion-context/dist/agent/opencode-native.js")
  const opencode = existsSync(DEFAULT_OPENCODE) ? DEFAULT_OPENCODE : "opencode"
  const folderFrozenPlugin = join(suiteDir, "pinned-arm", "plugin")
  const folderFrozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
  return { folderPlugin, folderDaemon, folderFrozenPlugin, folderFrozenDaemon, biliPlugin, opencode }
}

export interface RuntimeArtifact { role: string; destination: string; sha256: string }

function loadRuntimeArtifacts(manifestPath: string | null): { artifacts: RuntimeArtifact[]; errors: string[]; path: string | null } {
  if (!manifestPath || !existsSync(manifestPath)) return { artifacts: [], errors: [], path: manifestPath }
  try {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>
    const list = Array.isArray(raw.artifacts) ? raw.artifacts : []
    const artifacts: RuntimeArtifact[] = []
    for (const item of list) {
      if (!item || typeof item !== "object") continue
      const rec = item as Record<string, unknown>
      if (typeof rec.destination === "string" && typeof rec.sha256 === "string") {
        artifacts.push({ role: String(rec.role ?? ""), destination: rec.destination, sha256: rec.sha256 })
      }
    }
    return { artifacts, errors: [], path: manifestPath }
  } catch (error) {
    return { artifacts: [], errors: [`runtime manifest unreadable: ${String(error)}`], path: manifestPath }
  }
}

export function hashDirectoryTree(rootDir: string): string | null {
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) return null
  const files: string[] = []
  const visit = (absDir: string, relPrefix: string): void => {
    for (const name of readdirSync(absDir).sort()) {
      const abs = join(absDir, name)
      const rel = relPrefix ? `${relPrefix}/${name}` : name
      const st = statSync(abs)
      if (st.isDirectory()) visit(abs, rel)
      else if (st.isFile()) files.push(rel)
    }
  }
  visit(rootDir, "")
  if (files.length === 0) return null
  files.sort()
  const manifest = files
    .map((rel) => `${rel}:${sha256Hex(readFileSync(join(rootDir, ...rel.split("/"))))}\n`)
    .join("")
  return sha256Hex(manifest)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT"
}

function isPathWithinRoot(rootAbs: string, absPath: string): boolean {
  const root = resolve(rootAbs)
  const abs = resolve(absPath)
  return abs === root || abs.startsWith(`${root}/`)
}

interface PackagePathInspection {
  ok: boolean
  exists: boolean
  isFile: boolean
  isDirectory: boolean
  abs: string
  errors: string[]
}

/**
 * Inspect a POSIX-relative path from a package root without following symlinks.
 * Rejects traversal (`..`), symlink components, and resolved paths outside the root.
 */
function inspectPackagePath(packageRootAbs: string, relPosix: string, label: string): PackagePathInspection {
  const rootAbs = resolve(packageRootAbs)
  const errors: string[] = []
  const parts = relPosix.split("/")
  const result: PackagePathInspection = {
    ok: false,
    exists: false,
    isFile: false,
    isDirectory: false,
    abs: join(rootAbs, ...parts),
    errors,
  }
  if (!relPosix || relPosix.startsWith("/") || parts.some((p) => p === "" || p === "." || p === "..")) {
    errors.push(`${label} path outside package root refused: ${relPosix}`)
    return result
  }
  let rootReal: string
  try {
    const rootStat = lstatSync(rootAbs)
    if (rootStat.isSymbolicLink()) {
      errors.push(`symlink refused for ${label} package root: ${rootAbs}`)
      return result
    }
    if (!rootStat.isDirectory()) {
      errors.push(`${label} package root is not a directory: ${rootAbs}`)
      return result
    }
    rootReal = realpathSync(rootAbs)
  } catch (error) {
    if (isNotFoundError(error)) return result
    errors.push(`${label} package root unreadable: ${rootAbs}: ${errorText(error)}`)
    return result
  }
  let current = rootAbs
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]!)
    let st: ReturnType<typeof lstatSync>
    try {
      st = lstatSync(current)
    } catch (error) {
      result.abs = current
      if (!isNotFoundError(error)) errors.push(`${label} path unreadable: ${relPosix} at ${current}: ${errorText(error)}`)
      return result
    }
    result.abs = current
    if (st.isSymbolicLink()) {
      errors.push(`symlink refused in ${label} path: ${relPosix} at ${current}`)
      return result
    }
    if (!isPathWithinRoot(rootAbs, current)) {
      errors.push(`${label} path escapes package root: ${relPosix} at ${current}`)
      return result
    }
    let real: string
    try {
      real = realpathSync(current)
    } catch (error) {
      errors.push(`${label} path unreadable: ${relPosix} at ${current}: ${errorText(error)}`)
      return result
    }
    if (!isPathWithinRoot(rootReal, real)) {
      errors.push(`${label} path resolves outside package root: ${relPosix} at ${current} -> ${real}`)
      return result
    }
    if (i < parts.length - 1) {
      if (!st.isDirectory()) return result
    } else {
      result.exists = true
      result.isFile = st.isFile()
      result.isDirectory = st.isDirectory()
    }
  }
  result.ok = true
  return result
}

interface PackageTreeScan {
  entries: Map<string, string>
  errors: string[]
}

function scanPackageTree(packageRootAbs: string, relStart: string, label: string): PackageTreeScan {
  const entries = new Map<string, string>()
  const rootInspection = inspectPackagePath(packageRootAbs, relStart, label)
  if (rootInspection.errors.length > 0) return { entries, errors: rootInspection.errors }
  if (!rootInspection.exists || !rootInspection.isDirectory) return { entries, errors: [] }
  const rootAbs = resolve(packageRootAbs)
  const rootReal = realpathSync(rootAbs)
  const errors: string[] = []
  const walk = (absDir: string, relDir: string): void => {
    let names: string[]
    try {
      names = readdirSync(absDir).sort()
    } catch (error) {
      errors.push(`${label} directory unreadable: ${relDir} at ${absDir}: ${errorText(error)}`)
      return
    }
    for (const name of names) {
      const abs = join(absDir, name)
      const rel = `${relDir}/${name}`
      let st: ReturnType<typeof lstatSync>
      try {
        st = lstatSync(abs)
      } catch (error) {
        errors.push(`${label} path unreadable: ${rel} at ${abs}: ${errorText(error)}`)
        continue
      }
      if (st.isSymbolicLink()) {
        errors.push(`symlink refused in ${label} tree: ${rel} at ${abs}`)
        continue
      }
      if (!isPathWithinRoot(rootAbs, abs)) {
        errors.push(`${label} path escapes package root: ${rel} at ${abs}`)
        continue
      }
      try {
        const real = realpathSync(abs)
        if (!isPathWithinRoot(rootReal, real)) {
          errors.push(`${label} path resolves outside package root: ${rel} at ${abs} -> ${real}`)
          continue
        }
      } catch (error) {
        errors.push(`${label} path unreadable: ${rel} at ${abs}: ${errorText(error)}`)
        continue
      }
      if (st.isDirectory()) walk(abs, rel)
      else if (st.isFile()) entries.set(rel, abs)
    }
  }
  walk(rootInspection.abs, relStart)
  return { entries, errors }
}

/**
 * Whole arm-package digest for the folder plugin: package root is the plugin
 * directory's parent; includes plugin/<file> (the configured plugin directory,
 * whatever its basename), tools/**, project/settings-v3.json,
 * project/profiles/**, and protocol/** if present. Same include set for the
 * pinned-arm and fixed-worktree arms; excludes daemon binaries and build output.
 * Refuses (throws) on symlinks or paths resolving outside the package root.
 */
export function hashFolderPackage(pluginPath: string | null): string | null {
  if (!pluginPath) return null
  const pluginAbs = resolve(pluginPath)
  const packageRoot = dirname(pluginAbs)
  const pluginBase = basename(pluginAbs)
  const entries = new Map<string, string>()
  const errors: string[] = []
  const collect = (scan: PackageTreeScan): void => {
    for (const [rel, abs] of scan.entries) entries.set(rel, abs)
    errors.push(...scan.errors)
  }
  const pluginInspection = inspectPackagePath(packageRoot, pluginBase, "folder package")
  if (pluginInspection.errors.length > 0) errors.push(...pluginInspection.errors)
  else if (pluginInspection.exists) {
    if (pluginInspection.isDirectory) collect(scanPackageTree(packageRoot, pluginBase, "folder package"))
    else if (pluginInspection.isFile) entries.set(pluginBase, pluginInspection.abs)
  }
  collect(scanPackageTree(packageRoot, "tools", "folder package"))
  const settingsInspection = inspectPackagePath(packageRoot, "project/settings-v3.json", "folder package")
  if (settingsInspection.errors.length > 0) errors.push(...settingsInspection.errors)
  else if (settingsInspection.exists && settingsInspection.isFile) entries.set("project/settings-v3.json", settingsInspection.abs)
  collect(scanPackageTree(packageRoot, "project/profiles", "folder package"))
  collect(scanPackageTree(packageRoot, "protocol", "folder package"))
  if (errors.length > 0) throw new Error(`folder package hash refused: ${errors.join("; ")}`)
  if (entries.size === 0) return null
  const lines: string[] = []
  for (const rel of [...entries.keys()].sort()) {
    const abs = entries.get(rel)!
    try {
      lines.push(`${rel}:${sha256Hex(readFileSync(abs))}\n`)
    } catch (error) {
      errors.push(`folder package file unreadable: ${rel} at ${abs}: ${errorText(error)}`)
    }
  }
  if (errors.length > 0) throw new Error(`folder package hash refused: ${errors.join("; ")}`)
  return sha256Hex(lines.join(""))
}

/** Parse one PROVENANCE.md per-file hash table row: `| bytes | [mode |] sha | path |`. */
export function parseProvenanceRows(text: string): Array<{ path: string; sha: string }> {
  const rows: Array<{ path: string; sha: string }> = []
  for (const line of text.split(/\r?\n/)) {
    const m = /^\|\s*\d+\s*\|\s*(?:\d+\s*\|\s*)?`([0-9a-f]{64})`\s*\|\s*`([^`]+)`\s*\|\s*$/.exec(line)
    if (m) rows.push({ sha: m[1]!, path: m[2]! })
  }
  return rows
}

/**
 * Locate the nearest ancestor directory named `pinned-arm` for a path.
 * Returns the pinned-arm root and the POSIX-relative path beneath it.
 */
export function findPinnedArmRoot(path: string): { root: string; rel: string } | null {
  const abs = resolve(path)
  const parts = abs.split("/")
  let idx = -1
  for (let i = parts.length - 2; i >= 1; i--) {
    if (parts[i] === "pinned-arm") {
      idx = i
      break
    }
  }
  if (idx < 0) return null
  const root = parts.slice(0, idx + 1).join("/") || "/"
  const rel = parts.slice(idx + 1).join("/")
  return { root, rel }
}

/**
 * Refuse inconsistent arm selection: folderPlugin and folderDaemon must both be
 * inside a pinned-arm tree or both outside it. Mixing silently combines frozen
 * v0.1.0 code with worktree code.
 */
export function verifyPinnedArmConfiguration(folderPlugin: string | null, folderDaemon: string | null): string[] {
  const pluginAbs = folderPlugin ? resolve(folderPlugin) : null
  const daemonAbs = folderDaemon ? resolve(folderDaemon) : null
  const pluginPinned = pluginAbs ? findPinnedArmRoot(pluginAbs) !== null : false
  const daemonPinned = daemonAbs ? findPinnedArmRoot(daemonAbs) !== null : false
  if (pluginPinned === daemonPinned) return []
  const describe = (path: string | null, pinned: boolean): string =>
    `${path ?? "(unset)"} (${pinned ? "inside pinned-arm" : "outside pinned-arm"})`
  return [
    `mixed pinned-arm configuration refused: folderPlugin and folderDaemon must both be inside or both outside a pinned-arm directory; folderPlugin=${describe(pluginAbs, pluginPinned)}; folderDaemon=${describe(daemonAbs, daemonPinned)}`,
  ]
}

/**
 * The frozen Folder arm must use the pinned-arm package and daemon together;
 * worktree or mixed paths are refused for that arm.
 */
export function verifyFrozenArmConfiguration(folderFrozenPlugin: string | null, folderFrozenDaemon: string | null): string[] {
  const pluginAbs = folderFrozenPlugin ? resolve(folderFrozenPlugin) : null
  const daemonAbs = folderFrozenDaemon ? resolve(folderFrozenDaemon) : null
  const pluginPinned = pluginAbs ? findPinnedArmRoot(pluginAbs) !== null : false
  const daemonPinned = daemonAbs ? findPinnedArmRoot(daemonAbs) !== null : false
  if (pluginPinned && daemonPinned) return []
  return [
    `folder-frozen arm requires pinned-arm folder plugin and daemon together: plugin=${pluginAbs ?? "(unset)"} (${pluginPinned ? "inside pinned-arm" : "outside pinned-arm"}); daemon=${daemonAbs ?? "(unset)"} (${daemonPinned ? "inside pinned-arm" : "outside pinned-arm"})`,
  ]
}

/**
 * In-repo anchors for the frozen arm, independent of the pinned tree's own
 * PROVENANCE.md (a tree must not attest itself). Reconciled 2026-12-28: the
 * 2026-12-28 live run's `folderPackageTree` digest `12dfaffd...` was the
 * then-worktree plugin, not this frozen tree; `45225575...aa52d` below is the
 * frozen pinned-arm package (still matching PROVENANCE.md's expected digest),
 * and `8d307e52...866c3c5` is the genuine frozen daemon binary. The Dec-28
 * mismatch was the plugin side plus a daemon loaded from outside pinned-arm.
 */
export const PINNED_FOLDER_PACKAGE_DIGEST = "452255757f29956e1c2a816ee5a5e4e0a8f061382c3e65b52e2ea066b28aa52d"
export const PINNED_FOLDER_DAEMON_SHA256 = "8d307e52c332218d743286750b395d8d015f22db5d3cbc57059d1ecae866c3c5"

/**
 * Fail-closed per-file provenance gate for a pinned-arm folder package: when the
 * configured folder plugin path lies inside a `pinned-arm` directory, every file
 * listed in that tree's PROVENANCE.md must exist, be contained in the package
 * root, and match its recorded SHA-256; every file in the package trees must be
 * listed; symlinks and unreadable/missing PROVENANCE refuse. Non-pinned paths are
 * not gated here.
 */
export function verifyPinnedPackageProvenance(folderPlugin: string | null): string[] {
  if (!folderPlugin) return []
  const abs = resolve(folderPlugin)
  const pinned = findPinnedArmRoot(abs)
  if (!pinned) return []
  const root = pinned.root
  const pluginRel = pinned.rel
  const provenancePath = join(root, "PROVENANCE.md")
  if (!existsSync(provenancePath)) {
    return [`pinned arm PROVENANCE.md missing: ${provenancePath}`]
  }
  let text: string
  try {
    text = readFileSync(provenancePath, "utf8")
  } catch (error) {
    return [`pinned arm PROVENANCE.md unreadable: ${provenancePath}: ${errorText(error)}`]
  }
  const rows = parseProvenanceRows(text)
  if (rows.length === 0) {
    return [`pinned arm PROVENANCE.md unparseable or has no verifiable file rows: ${provenancePath}`]
  }
  const errors: string[] = []
  const listedPaths = new Set<string>()
  for (const row of rows) {
    listedPaths.add(row.path)
    const inspection = inspectPackagePath(root, row.path, "pinned arm")
    if (inspection.errors.length > 0) {
      errors.push(...inspection.errors)
      continue
    }
    if (!inspection.exists) {
      errors.push(`pinned arm PROVENANCE.md lists missing file: ${row.path} at ${inspection.abs}`)
      continue
    }
    if (!inspection.isFile) {
      errors.push(`pinned arm PROVENANCE.md lists non-regular file: ${row.path} at ${inspection.abs}`)
      continue
    }
    let actual: string
    try {
      actual = sha256Hex(readFileSync(inspection.abs))
    } catch (error) {
      errors.push(`pinned arm file unreadable: ${row.path} at ${inspection.abs}: ${errorText(error)}`)
      continue
    }
    if (actual !== row.sha) {
      errors.push(`pinned arm hash mismatch for ${row.path} at ${inspection.abs}: expected ${row.sha}, got ${actual}`)
    }
  }
  const actualEntries = new Map<string, string>()
  const collect = (scan: PackageTreeScan): void => {
    for (const [rel, fileAbs] of scan.entries) actualEntries.set(rel, fileAbs)
    errors.push(...scan.errors)
  }
  const pluginInspection = inspectPackagePath(root, pluginRel, "pinned arm")
  if (pluginInspection.errors.length > 0) errors.push(...pluginInspection.errors)
  else if (pluginInspection.exists) {
    if (pluginInspection.isDirectory) collect(scanPackageTree(root, pluginRel, "pinned arm"))
    else if (pluginInspection.isFile) actualEntries.set(pluginRel, pluginInspection.abs)
  }
  collect(scanPackageTree(root, "tools", "pinned arm"))
  const settingsInspection = inspectPackagePath(root, "project/settings-v3.json", "pinned arm")
  if (settingsInspection.errors.length > 0) errors.push(...settingsInspection.errors)
  else if (settingsInspection.exists && settingsInspection.isFile) actualEntries.set("project/settings-v3.json", settingsInspection.abs)
  collect(scanPackageTree(root, "project/profiles", "pinned arm"))
  collect(scanPackageTree(root, "protocol", "pinned arm"))
  collect(scanPackageTree(root, "daemon", "pinned arm"))
  for (const rel of [...actualEntries.keys()].sort()) {
    if (!listedPaths.has(rel)) {
      errors.push(`pinned arm package contains unlisted file not in PROVENANCE.md: ${rel} at ${actualEntries.get(rel)!}`)
    }
  }
  // Anchor against the in-repo constant, not only the tree's own PROVENANCE.md:
  // a self-attesting tree passes its own rows even after its digest definition
  // or include set drifts.
  let packageDigest: string | null = null
  try {
    packageDigest = hashFolderPackage(abs)
  } catch (error) {
    errors.push(`pinned arm package digest unreadable at ${abs}: ${errorText(error)}`)
  }
  if (packageDigest !== PINNED_FOLDER_PACKAGE_DIGEST) {
    errors.push(`pinned arm package digest mismatch: expected ${PINNED_FOLDER_PACKAGE_DIGEST} (in-repo constant PINNED_FOLDER_PACKAGE_DIGEST), got ${packageDigest ?? "(none)"} at ${abs}`)
  }
  return errors
}

/**
 * Fail-closed provenance gate for a pinned-arm daemon: when the daemon path lies
 * at <any-root>/pinned-arm/daemon/<file>, its SHA-256 must equal the row in
 * <any-root>/pinned-arm/PROVENANCE.md. Missing/unparseable PROVENANCE or a
 * missing daemon row also refuses. Non-pinned paths are not gated here.
 */
export function verifyPinnedDaemonProvenance(folderDaemon: string | null): string[] {
  if (!folderDaemon) return []
  const abs = resolve(folderDaemon)
  const marker = "/pinned-arm/daemon/"
  const markerIndex = abs.lastIndexOf(marker)
  if (markerIndex < 0) return []
  const root = abs.slice(0, markerIndex + 1 + "pinned-arm".length)
  const rel = abs.slice(root.length + 1).split("/").join("/")
  const errors: string[] = []
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    errors.push(`pinned daemon missing or not a file: ${abs}`)
    return errors
  }
  const provenancePath = join(root, "PROVENANCE.md")
  if (!existsSync(provenancePath)) {
    errors.push(`pinned daemon PROVENANCE.md missing: ${provenancePath}`)
    return errors
  }
  let text: string
  try {
    text = readFileSync(provenancePath, "utf8")
  } catch (error) {
    errors.push(`pinned daemon PROVENANCE.md unreadable: ${provenancePath}: ${error instanceof Error ? error.message : String(error)}`)
    return errors
  }
  let rows: Array<{ path: string; sha: string }>
  try {
    rows = parseProvenanceRows(text)
  } catch (error) {
    errors.push(`pinned daemon PROVENANCE.md unparseable: ${provenancePath}: ${error instanceof Error ? error.message : String(error)}`)
    return errors
  }
  const rowsForDaemon = rows.filter((r) => r.path === rel)
  if (rowsForDaemon.length == 0) {
    errors.push(`pinned daemon PROVENANCE.md has no entry for ${rel}: ${provenancePath}`)
    return errors
  }
  const expected = rowsForDaemon[0]!.sha
  const actual = sha256Hex(readFileSync(abs))
  if (actual !== expected) {
    errors.push(`pinned daemon hash mismatch for ${rel} at ${abs}: expected ${expected}, got ${actual}`)
  }
  if (actual !== PINNED_FOLDER_DAEMON_SHA256) {
    errors.push(`pinned daemon hash mismatch vs in-repo constant for ${rel} at ${abs}: expected ${PINNED_FOLDER_DAEMON_SHA256} (PINNED_FOLDER_DAEMON_SHA256), got ${actual}`)
  }
  return errors
}

export function verifyArtifacts(paths: Record<string, string | null>, artifacts: RuntimeArtifact[], manifestPath: string | null): { hashes: Record<string, string | null>; errors: string[]; notes: string[] } {
  const hashes: Record<string, string | null> = {}
  const errors: string[] = []
  const notes: string[] = []
  // `folderPluginTree` and `folderPackageTree` share the plugin directory destination with
  // `folderPlugin`; keep legacy destination matching for the index-file digest and compare
  // tree/package digests by role.
  const byDest = new Map(artifacts.filter((a) => a.role !== "folderPluginTree" && a.role !== "folderPackageTree").map((a) => [resolve(a.destination), a]))
  const treeArtifacts = artifacts.filter((a) => a.role === "folderPluginTree")
  const packageArtifacts = artifacts.filter((a) => a.role === "folderPackageTree")
  for (const [name, p] of Object.entries(paths)) {
    if (!p) { hashes[name] = null; continue }
    const resolved = resolve(p)
    if (!existsSync(resolved)) {
      errors.push(`required live artifact missing: ${name}=${resolved}`)
      hashes[name] = null
      continue
    }
    const st = statSync(resolved)
    let digest: string | null = null
    if (st.isFile()) digest = sha256Hex(readFileSync(resolved))
    else {
      // Directories: hash entry file if present, otherwise record null and note.
      const idx = join(resolved, "index.js")
      const idxTs = join(resolved, "index.ts")
      if (existsSync(idx)) digest = sha256Hex(readFileSync(idx))
      else if (existsSync(idxTs)) digest = sha256Hex(readFileSync(idxTs))
    }
    hashes[name] = digest
    const expected = byDest.get(resolved)
    if (expected && digest !== expected.sha256) {
      errors.push(`artifact hash mismatch for ${name} at ${resolved}: expected ${expected.sha256}, got ${digest ?? "(directory/unreadable)"}`)
    } else if (expected && digest === expected.sha256) {
      notes.push(`artifact ${name} matches runtime manifest sha256 ${expected.sha256}`)
    }
  }
  const folderPluginPath = paths.folderPlugin
  const folderPluginResolved = folderPluginPath ? resolve(folderPluginPath) : null
  const folderPluginExists = folderPluginResolved ? existsSync(folderPluginResolved) : false
  const treeDigest = folderPluginResolved && folderPluginExists && statSync(folderPluginResolved).isDirectory()
    ? hashDirectoryTree(folderPluginResolved)
    : null
  hashes.folderPluginTree = treeDigest
  if (folderPluginResolved && folderPluginExists) {
    const expectedTree = treeArtifacts.find((a) => resolve(a.destination) === folderPluginResolved)
    if (expectedTree) {
      if (treeDigest !== expectedTree.sha256) {
        errors.push(`artifact hash mismatch for folderPluginTree at ${folderPluginResolved}: expected ${expectedTree.sha256}, got ${treeDigest ?? "(directory/unreadable)"}`)
      } else {
        notes.push(`artifact folderPluginTree matches runtime manifest sha256 ${expectedTree.sha256}`)
      }
    }
  }
  let packageDigest: string | null = null
  try {
    packageDigest = hashFolderPackage(folderPluginPath)
  } catch (error) {
    errors.push(errorText(error))
  }
  hashes.folderPackageTree = packageDigest
  if (folderPluginResolved && folderPluginExists) {
    const expectedPackage = packageArtifacts.find((a) => resolve(a.destination) === resolve(folderPluginPath!))
    if (expectedPackage) {
      if (packageDigest !== expectedPackage.sha256) {
        errors.push(`artifact hash mismatch for folderPackageTree at ${folderPluginResolved}: expected ${expectedPackage.sha256}, got ${packageDigest ?? "(directory/unreadable)"}`)
      } else {
        notes.push(`artifact folderPackageTree matches runtime manifest sha256 ${expectedPackage.sha256}`)
      }
    }
  }
  errors.push(...verifyPinnedPackageProvenance(folderPluginPath))
  void manifestPath
  return { hashes, errors, notes }
}

function portsInUse(ports: number[]): number[] {
  const proc = Bun.spawnSync(["ss", "-ltn"], { stdout: "pipe", stderr: "pipe" })
  if (proc.exitCode !== 0) return []
  const text = proc.stdout.toString()
  const busy: number[] = []
  for (const port of ports) {
    const re = new RegExp(`[:.]${port}\\s`)
    if (re.test(text)) busy.push(port)
  }
  return busy
}

export async function waitPortsFree(ports: number[], timeoutMs = 6000, intervalMs = 200): Promise<number[]> {
  const deadline = Date.now() + timeoutMs
  let busy = portsInUse(ports)
  while (busy.length > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, intervalMs))
    busy = portsInUse(ports)
  }
  return busy
}

/**
 * Stop only detached bili proxy children we can positively identify: a listener whose
 * `/proc/<pid>/cmdline` is bili's `dist/index.js start --host ... --port <port>` (or
 * the `opencode-native.js start ...` wrapper). Never signals an unrelated listener.
 */
export function isOwnedBiliProxyArgv(argv: string[], port: number): boolean {
  const portIdx = argv.indexOf("--port")
  if (portIdx < 0 || argv[portIdx + 1] !== String(port)) return false
  const startIdx = argv.findIndex((a, i) => a === "start" && i > 0)
  if (startIdx < 1) return false
  const script = argv[startIdx - 1] ?? ""
  const isBiliScript = /(?:^|\/)bili\/dist\/(?:index\.js|agent\/opencode-native\.js)$/.test(script) || script.endsWith("opencode-native.js")
  if (!isBiliScript) return false
  // Either `node <script> start ...` or `<script> start ...`
  return argv[startIdx] === "start"
}

export function stopOwnedBiliProxies(ports: number[]): number[] {
  const proc = Bun.spawnSync(["ss", "-ltnp"], { stdout: "pipe", stderr: "pipe" })
  if (proc.exitCode !== 0) return []
  const text = proc.stdout.toString()
  const stopped: number[] = []
  for (const port of ports) {
    const lineRe = new RegExp(`[:.]${port}\\s`)
    for (const line of text.split("\n")) {
      if (!lineRe.test(line)) continue
      const pidMatch = /pid=(\d+)/.exec(line)
      if (!pidMatch) continue
      const pid = Number(pidMatch[1])
      let argv: string[] = []
      try {
        argv = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean)
      } catch { continue }
      if (!isOwnedBiliProxyArgv(argv, port)) continue
      try {
        Bun.spawnSync(["kill", "-TERM", String(pid)], { stdout: "pipe", stderr: "pipe" })
        stopped.push(pid)
      } catch {}
    }
  }
  return stopped
}

export async function runSuite(options: RunnerOptions): Promise<RunnerResult> {
  const capErrors = validateCaps(options.caps)
  if (capErrors.length > 0) throw new Error(capErrors.join("; "))
  const suiteDir = resolve(options.suiteDir)
  const workspaceDir = dirname(suiteDir)
  const outDir = resolve(options.outDir)
  ensureDir(outDir)
  ensureDir(join(outDir, "runs"))
  ensureDir(join(outDir, "work"))

  const manifest = loadManifest({
    suiteDir,
    manifestPath: options.manifestPath,
    pricesPath: options.pricesPath,
    modelOverride: options.model,
    tasksFilter: options.tasks,
  })
  if (manifest.errors.length > 0) throw new Error(`manifest errors: ${manifest.errors.join("; ")}`)
  const warnings = [...manifest.warnings]
  const evidenceNotes: string[] = []

  const tasks = manifest.tasks
  if (tasks.length === 0) throw new Error("no tasks selected")
  const arms = (options.arms && options.arms.length > 0 ? options.arms : [...ARMS]).filter((a) => (ARMS as readonly string[]).includes(a))
  if (arms.length === 0) throw new Error("no valid arms selected")
  const repeatsInput = options.repeats ?? 3
  const repeatsInfo = parseRepeats(repeatsInput, options.allowFewerRepeats === true)
  if (repeatsInfo.warning) warnings.push(repeatsInfo.warning)

  // Phase 4 item 11 (live tier gets the offline tier's scratch-root
  // enforcement): validate the scratch root, preflight every selected
  // fixture build against the builder's beneath-scratch --out rule, and —
  // for paid runs — size-check the caps (item 9) BEFORE any run starts.
  // The Dec-28 suites lost 12 runs to discovering the fixture rule mid-loop.
  const scratchRoot = validateScratchRoot(options.scratchRoot ?? DEFAULT_SCRATCH_ROOT)
  const fixtureSuiteToken = shortId(8)
  const fixturePreflightErrors: string[] = []
  for (const task of tasks) {
    fixturePreflightErrors.push(...preflightFixtureBuild(suiteDir, task, join(scratchRoot, "angle-live-fixtures", fixtureSuiteToken, `preflight-${task.id}`), scratchRoot))
  }
  if (fixturePreflightErrors.length > 0) throw new Error(`fixture preflight failed before any run: ${fixturePreflightErrors.join("; ")}`)
  if (options.mode === "live") {
    const maxWindow = Math.max(...tasks.map((t) => t.window_tokens))
    const sizingErrors = sizedCapsErrors(options.caps, maxWindow)
    if (sizingErrors.length > 0) throw new Error(`caps too small for a paid run to complete at least one arm: ${sizingErrors.join("; ")}`)
  }

  const seed = options.seed ?? shortId(12)
  const schedule = buildSchedule({ tasks: tasks.map((t) => t.id), arms, repeats: repeatsInfo.repeats, seed })
  const interleave = checkInterleaving(schedule)
  if (!interleave.ok) throw new Error(`schedule interleaving check failed: ${interleave.issues.join("; ")}`)
  writeJsonSync(join(outDir, "schedule.json"), schedule)

  const defaults = resolveDefaults(suiteDir, workspaceDir)
  const opencodeBin = options.opencodeBin ?? manifest.opencode_bin ?? defaults.opencode
  const folderPlugin = options.folderPlugin ?? defaults.folderPlugin
  const folderDaemon = options.folderDaemon ?? defaults.folderDaemon
  const folderFrozenPlugin = options.folderFrozenPlugin ?? defaults.folderFrozenPlugin
  const folderFrozenDaemon = options.folderFrozenDaemon ?? defaults.folderFrozenDaemon
  const biliDist = options.biliDist ?? null
  const biliPlugin = options.biliPlugin ?? (biliDist ? dirname(biliDist) : defaults.biliPlugin)
  // `undefined` = default runtime manifest when present; an explicit `null`
  // = caller deliberately runs without a manifest (tests/stub probes). `??`
  // cannot express that distinction, so compare against `undefined`.
  const explicitNoManifest = options.runtimeManifestPath === null
  const runtimeManifestPath = options.runtimeManifestPath === undefined
    ? (existsSync(DEFAULT_RUNTIME_MANIFEST) ? DEFAULT_RUNTIME_MANIFEST : null)
    : options.runtimeManifestPath
  const runtime = loadRuntimeArtifacts(runtimeManifestPath)
  if (runtime.errors.length > 0 && options.mode === "live") throw new Error(runtime.errors.join("; "))

  const modelRoute = manifest.model.route
  const armConfigErrors = verifyPinnedArmConfiguration(folderPlugin, folderDaemon)
  if (armConfigErrors.length > 0) {
    throw new Error(armConfigErrors.join("; "))
  }

  const daemonProvenanceErrors = verifyPinnedDaemonProvenance(folderDaemon)
  if (daemonProvenanceErrors.length > 0) {
    throw new Error(`pinned daemon provenance check failed: ${daemonProvenanceErrors.join("; ")}`)
  }

  const packageProvenanceErrors = verifyPinnedPackageProvenance(folderPlugin)
  if (packageProvenanceErrors.length > 0) {
    throw new Error(`pinned package provenance check failed: ${packageProvenanceErrors.join("; ")}`)
  }

  try {
    hashFolderPackage(folderPlugin)
  } catch (error) {
    throw new Error(`folder package check failed: ${errorText(error)}`)
  }

  const frozenArmErrors = verifyFrozenArmConfiguration(folderFrozenPlugin, folderFrozenDaemon)
  if (frozenArmErrors.length > 0) throw new Error(frozenArmErrors.join("; "))
  const frozenDaemonErrors = verifyPinnedDaemonProvenance(folderFrozenDaemon)
  if (frozenDaemonErrors.length > 0) throw new Error(`pinned frozen daemon provenance check failed: ${frozenDaemonErrors.join("; ")}`)
  const frozenPackageErrors = verifyPinnedPackageProvenance(folderFrozenPlugin)
  if (frozenPackageErrors.length > 0) throw new Error(`pinned frozen package provenance check failed: ${frozenPackageErrors.join("; ")}`)
  try {
    hashFolderPackage(folderFrozenPlugin)
  } catch (error) {
    throw new Error(`frozen folder package check failed: ${errorText(error)}`)
  }

  if (options.mode === "live" && (options.credentialSource ?? "db") !== "none") {
    const provider = modelRoute.split("/")[0] ?? manifest.model.provider
    const cred = resolveProviderCredential({
      source: options.credentialSource ?? "db",
      dbPath: options.credentialDbPath ?? DEFAULT_CREDENTIAL_DB,
      parentEnv: options.parentEnv ?? process.env,
      provider,
    })
    if (!cred.used) {
      throw new Error(`live ${provider} provider credential unavailable (${cred.note}); refusing to start paid live run`)
    }
  }

  const artifacts = { opencode: opencodeBin, folderPlugin, folderDaemon, biliPlugin, biliDist }
  if (options.mode === "live") {
    // Gated by default, not recorded after the fact: a live run must bind its
    // daemon and folder package to runtime-manifest hashes before any paid
    // session starts. `FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED=1` is the
    // explicit, logged opt-out for a manifest-less local probe.
    if (process.env.FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED !== "1" && !explicitNoManifest) {
      const daemonManifested = folderDaemon ? runtime.artifacts.some((a) => resolve(a.destination) === resolve(folderDaemon)) : false
      const packageManifested = folderPlugin ? runtime.artifacts.some((a) => resolve(a.destination) === resolve(folderPlugin)) : false
      const missing: string[] = []
      if (!daemonManifested) missing.push(`folderDaemon (${folderDaemon ?? "(unset)"})`)
      if (!packageManifested) missing.push("folderPackageTree")
      if (missing.length > 0) {
        throw new Error(
          `live artifact check failed: runtime manifest does not bind ${missing.join(", ")} (manifest: ${runtimeManifestPath ?? "(none)"}); ` +
            `supply a runtime manifest with folderDaemon + folderPackageTree hashes, or set FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED=1 to run unmanifested`,
        )
      }
    } else if (process.env.FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED === "1") {
      evidenceNotes.push("live run UNMANIFESTED by FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED=1: daemon/package hashes recorded, not gated")
    } else {
      evidenceNotes.push("live run UNMANIFESTED by explicit runtimeManifestPath=null: daemon/package hashes recorded, not gated")
    }
    const verify = verifyArtifacts(artifacts, runtime.artifacts, runtimeManifestPath)
    if (verify.errors.length > 0) throw new Error(`live artifact check failed: ${verify.errors.join("; ")}`)
    evidenceNotes.push(...verify.notes)
    if (runtimeManifestPath) evidenceNotes.push(`runtime manifest: ${runtimeManifestPath}`)
  }

  const budget = new Budget(options.caps)
  const scheduleId = schedule.schedule_id
  const mode = options.mode
  const serverPassword = shortId(24)
  const metrics: RunMetrics[] = []
  const runIds: string[] = []
  const skipped: MetaDoc["stop_report"]["skipped"] = []
  let completed = 0
  let quotaStopReason: string | null = null
  let invalidRun: string | null = null
  const created_at = nowIso()
  const ledgerPath = join(outDir, "ledger.jsonl")
  writeTextSync(ledgerPath, "")

  for (const entry of schedule.order) {
    const task = tasks.find((t) => t.id === entry.task)!
    if (budget.state.capped || quotaStopReason !== null) {
      skipped.push({ order_index: entry.order_index, task: entry.task, arm: entry.arm })
      continue
    }
    const runId = sanitiseRunId(`${String(entry.order_index).padStart(3, "0")}-${entry.task}-r${entry.repeat}-${entry.arm}`)
    // Phase 4 item 11: every repeat manifest carries its own schedule id.
    const entryScheduleId = scheduleIdForEntry(schedule, entry)
    runIds.push(runId)
    const runDir = join(outDir, "runs", runId)
    const workDir = join(outDir, "work", runId)
    ensureDir(runDir)
    ensureDir(workDir)
    const startedAt = nowIso()
    const promptText = task.prompt_text ?? ""
    if (!promptText) throw new Error(`task ${task.id} has no prompt text`)

    // Materialize fixture into a fresh repo under the validated scratch
    // root (the builder refuses --out beneath anything else), regardless of
    // where the evidence --out lives.
    const fixtureWorkDir = join(scratchRoot, "angle-live-fixtures", fixtureSuiteToken, runId)
    const fixture = materializeFixture(suiteDir, manifest, task, fixtureWorkDir, scratchRoot)
    if (fixture.errors.length > 0 || !fixture.verified) {
      const raw: RawLiveRun = {
        schema_version: "angle-suite.live.raw.v1",
        run_id: runId,
        schedule_id: entryScheduleId,
        arm: entry.arm,
        task: entry.task,
        repeat: entry.repeat,
        order_index: entry.order_index,
        mode,
        status: "blocked",
        reason: `fixture materialization failed: ${fixture.errors.join("; ") || "commit verification failed"}`,
        startedAt,
        endedAt: nowIso(),
        wallMs: 0,
        providerMs: 0,
        localMs: 0,
        foldBlockedMs: 0,
        foldBlockedBuckets: {},
        requests: [],
        folds: [],
        toolCalls: [],
        managerEvents: [],
        transcript: [],
        rawEventsPath: null,
        finalOutput: "",
        errors: fixture.errors.length > 0 ? fixture.errors : ["fixture commit not verified"],
        env: {},
        fixture: { commit: fixture.commit, expectedCommit: fixture.expectedCommit, path: fixture.path, verified: fixture.verified },
        caps: options.caps,
        model: { route: modelRoute, provider: manifest.model.provider, id: manifest.model.id, canonicalRoute: manifest.model.canonical_route, recordedRoute: null },
        configSummary: {},
        status_final: "blocked",
        extension5: {} as RawLiveRun["extension5"],
        shortening: extractShorteningEvidence({ arm: entry.arm, reason: `fixture materialization failed: ${fixture.errors.join("; ") || "commit verification failed"}` }),
        waiting: extractWaitingEvidence({ arm: entry.arm }),
        seed,
      }
      writeJsonSync(join(runDir, "raw.json"), raw)
      const sheet = loadScoringForTask(task, suiteDir)
      const m = computeRunMetrics(raw, { sheet: sheet.sheet, facts: loadFactsForTask(task, manifest), probes: task.id === "needle" ? loadProbesForTask(task, manifest) : [], windowTokens: task.window_tokens }, runDir)
      writeJsonSync(join(runDir, "metrics.json"), m)
      metrics.push(m)
      completed += 1
      appendLedger(ledgerPath, { order_index: entry.order_index, run_id: runId, task: entry.task, arm: entry.arm, repeat: entry.repeat, status: raw.status, reason: raw.reason })
      continue
    }

    let plan: CleanEnvPlan | null = null
    const buildPlan = () => buildCleanEnv({
      arm: entry.arm,
      task,
      manifest,
      runId,
      workRoot: outDir,
      modelRoute,
      credential: { source: options.credentialSource ?? "db", dbPath: options.credentialDbPath ?? DEFAULT_CREDENTIAL_DB, parentEnv: options.parentEnv ?? process.env },
      opencodeBin,
      folderPlugin,
      folderDaemon,
      folderFrozenPlugin,
      folderFrozenDaemon,
      biliPlugin,
      biliSettingsPath: options.biliSettingsPath,
      folderSettingsPath: options.folderSettingsPath,
      contextLimit: task.window_tokens,
      serverPassword,
      baselineAssert: true,
    })

    let raw: RawLiveRun
    let events: Array<Record<string, unknown>> = []
    try {
      plan = buildPlan()
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      raw = blockedRaw({ runId, scheduleId: entryScheduleId, entry, mode, modelRoute, manifest, options, fixture, startedAt, seed, reason: msg, fixtureVerified: fixture })
      writeJsonSync(join(runDir, "raw.json"), raw)
      const sheet = loadScoringForTask(task, suiteDir)
      const m = computeRunMetrics(raw, { sheet: sheet.sheet, facts: loadFactsForTask(task, manifest), probes: task.id === "needle" ? loadProbesForTask(task, manifest) : [], windowTokens: task.window_tokens }, runDir)
      writeJsonSync(join(runDir, "metrics.json"), m)
      metrics.push(m)
      completed += 1
      appendLedger(ledgerPath, { order_index: entry.order_index, run_id: runId, task: entry.task, arm: entry.arm, repeat: entry.repeat, status: raw.status, reason: raw.reason })
      continue
    }

    try {
      if (mode === "fake") {
        const sheet = loadScoringForTask(task, suiteDir)
        const out = runFakeAdapter({
          entry,
          manifest,
          task,
          sheet: sheet.sheet,
          prices: manifest.prices,
          modelRoute,
          seed,
          runId,
          scheduleId: entryScheduleId,
          caps: options.caps,
          budget,
          envPlan: plan,
          startedAt,
        })
        raw = out.raw
        events = out.events
        if (options.fakeQuotaAtOrderIndex !== undefined && options.fakeQuotaAtOrderIndex !== null && entry.order_index === options.fakeQuotaAtOrderIndex) {
          raw.status = "invalid"
          raw.status_final = "invalid"
          raw.reason = "provider quota refusal: HTTP 429 quota code 2056 (fake simulation)"
          raw.errors.push(raw.reason)
        }
      } else {
        const pre = assertLivePreconditions(plan, {
          arm: entry.arm,
          opencodeBin,
          biliPlugin,
          folderPlugin,
          folderDaemon,
          folderFrozenPlugin,
          folderFrozenDaemon,
        })
        if (pre.length > 0) throw new Error(`live preconditions failed: ${pre.join("; ")}`)
        if (entry.arm === "bili") {
          const busy = portsInUse(BILI_PORTS)
          if (busy.length > 0) throw new Error(`bili proxy port(s) already in use before run: ${busy.join(",")}; clean detached proxies before starting`)
        }
        const out = await runLiveAdapter({
          runId,
          scheduleId: entryScheduleId,
          arm: entry.arm,
          task,
          repeat: entry.repeat,
          orderIndex: entry.order_index,
          seed,
          mode: "live",
          plan,
          opencodeBin,
          repoDir: fixture.path,
          promptText,
          serverPassword,
          prices: manifest.prices,
          budget,
          model: { route: modelRoute, provider: manifest.model.provider, id: manifest.model.id, canonicalRoute: manifest.model.canonical_route },
          caps: options.caps,
          fixture: { commit: fixture.commit, expectedCommit: fixture.expectedCommit, path: fixture.path, verified: fixture.verified },
          runDir,
          taskTimeoutMs: options.taskTimeoutMs,
          startupTimeoutMs: options.startupTimeoutMs,
        })
        raw = out.raw
        events = out.events
        if (entry.arm === "bili") {
          // Detached bili proxy self-stops via its parent watchdog (about 10s); wait for that first.
          let busyAfter = await waitPortsFree(BILI_PORTS, 12_000, 250)
          if (busyAfter.length > 0) {
            const stoppedPids = stopOwnedBiliProxies(busyAfter)
            if (stoppedPids.length > 0) {
              evidenceNotes.push(`stopped detached bili proxy pid(s) ${stoppedPids.join(",")} still listening after run ${runId}`)
              busyAfter = await waitPortsFree(busyAfter, 3000, 200)
            }
          }
          if (busyAfter.length > 0) evidenceNotes.push(`bili proxy port(s) still listening after run ${runId}: ${busyAfter.join(",")}`)
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      raw = blockedRaw({ runId, scheduleId: entryScheduleId, entry, mode, modelRoute, manifest, options, fixture, startedAt, seed, reason: msg, fixtureVerified: fixture, plan })
      events = []
    }

    raw.startedAt = raw.startedAt || startedAt
    raw.schedule_id = entryScheduleId
    raw.order_index = entry.order_index
    raw.repeat = entry.repeat
    raw.mode = mode
    raw.seed = seed
    raw.configSummary = {
      ...(raw.configSummary ?? {}),
      arm: entry.arm,
      effectiveConstants: plan?.armConfig[entry.arm] ?? null,
      cleanConfigPath: plan?.configPath ?? null,
      credential: plan?.credential ?? null,
      baseline_assertion: "phase1-pinned-baseline",
      runtime_hashes: verifyArtifacts(artifacts, runtime.artifacts, runtimeManifestPath).hashes,
    }
    writeJsonSync(join(runDir, "raw.json"), raw)
    writeJsonSync(join(runDir, "transcript.json"), raw.transcript)
    if (raw.errors.length > 0) writeJsonSync(join(runDir, "errors.json"), raw.errors)
    if (raw.rawEventsPath) {
      // events.raw.jsonl already written by live adapter; also write sample event list from fake.
      if (mode === "fake") writeJsonSync(join(runDir, "events.redacted.json"), events.map((e) => ({ ...e })))
    } else if (events.length > 0) {
      writeJsonSync(join(runDir, "events.redacted.json"), events)
    }
    const sheet = loadScoringForTask(task, suiteDir)
    const m = computeRunMetrics(
      raw,
      {
        sheet: sheet.sheet,
        facts: loadFactsForTask(task, manifest),
        probes: task.id === "needle" ? loadProbesForTask(task, manifest) : [],
        windowTokens: task.window_tokens,
      },
      runDir,
    )
    writeJsonSync(join(runDir, "metrics.json"), m)
    metrics.push(m)
    completed += 1
    appendLedger(ledgerPath, { order_index: entry.order_index, run_id: runId, task: entry.task, arm: entry.arm, repeat: entry.repeat, status: raw.status, reason: raw.reason, requests: raw.requests.length, wallMs: raw.wallMs })
    if (raw.status_final === "invalid" && quotaStopReason === null) {
      quotaStopReason = raw.reason ?? "provider quota refusal (HTTP 429)"
      invalidRun = runId
    }
  }

  const stopReason = quotaStopReason !== null
    ? `invalid:${quotaStopReason}`
    : budget.state.capHit ? `cap:${budget.state.capHit}` : null
  const stopReport: MetaDoc["stop_report"] = {
    capped: budget.state.capped,
    cap_hit: budget.state.capHit,
    reason: stopReason,
    invalid_run: invalidRun,
    skipped,
    completed,
    total: schedule.order.length,
  }
  writeJsonSync(join(outDir, "stop-report.json"), stopReport)

  const meta: MetaDoc = {
    schema_version: "angle-suite.live.meta.v1",
    suite: "folder-angle-suite",
    mode,
    created_at,
    completed_at: nowIso(),
    suite_dir: suiteDir,
    out_dir: outDir,
    schedule_id: scheduleId,
    seed,
    manifest: {
      path: manifest.path,
      source: manifest.source,
      schema_version: manifest.schema_version,
      arms: manifest.arms,
      fixture_expected_commit: manifest.fixture_expected_commit,
    },
    // Note: `manifest.arms` reflects the frozen spec/manifest.json pins (e.g.
    // v0.1.0), NOT necessarily the live arm binary executed — see `runtime_hashes`.
    model: {
      route: modelRoute,
      provider: manifest.model.provider,
      id: manifest.model.id,
      canonical_route: manifest.model.canonical_route,
      context_window: manifest.model.context_window,
      output_limit: manifest.model.output_limit,
      price_sheet: manifest.prices_source,
      prices: manifest.prices,
    },
    opencode: {
      binary: opencodeBin,
      version: manifest.opencode_version,
      output_token_max: manifest.model.output_limit,
      expected_version: manifest.opencode_version,
    },
    runtime_hashes: verifyArtifacts(artifacts, runtime.artifacts, runtimeManifestPath).hashes,
    arms_used: arms,
    tasks_used: tasks.map((t) => t.id),
    repeats: repeatsInfo.repeats,
    caps: options.caps,
    budget_final: budget.snapshot(),
    stop_report: stopReport,
    arm_constants: tasks.map((task) => ({
      task: task.id,
      window_tokens: task.window_tokens,
      folder: { ...loadBaselineConstants().folder.expected },
      "folder-frozen": { ...loadBaselineConstants().folder_frozen.expected },
      // Phase 4 item 12: bili recipe (pin, variant, output cap, per-task
      // compress/prompt constants) recorded beside the folder recipe.
      bili: biliRecipe(task, manifest.model.output_limit),
      control: {},
    })),
    schedule,
    grader: {},
    warnings,
    evidence_notes: [
      ...evidenceNotes,
      "raw run evidence stored under runs/<run_id>/raw.json, events.raw.jsonl (live) or events.redacted.json (fake), transcript.json, errors.json, server.redacted.log (live).",
      `mode=${mode}; paidRequests=${mode === "live" ? "live adapter only" : "0 (fake adapter, no network)"}`,
    ],
    redaction: "Secrets and credentials are never written; env evidence and server logs are scrubbed; API keys excluded from process env evidence.",
  }
  writeJsonSync(join(outDir, "meta.json"), meta)
  refreshReports(outDir, meta, metrics, manifest)
  return { meta, schedule, metrics, stopReport, runIds }
}

function appendLedger(path: string, rec: Record<string, unknown>): void {
  const existing = existsSync(path) ? readFileSync(path, "utf8") : ""
  writeTextSync(path, existing + JSON.stringify(rec) + "\n")
}

function blockedRaw(input: {
  runId: string
  scheduleId: string
  entry: ScheduleDoc["order"][number]
  mode: "live" | "fake"
  modelRoute: string
  manifest: ManifestDoc
  options: RunnerOptions
  fixture: ReturnType<typeof materializeFixture>
  startedAt: string
  seed: string
  reason: string
  fixtureVerified?: boolean | ReturnType<typeof materializeFixture> | CleanEnvPlan
  plan?: CleanEnvPlan | null
}): RawLiveRun {
  const f = typeof input.fixture === "object" && "path" in input.fixture ? input.fixture : null
  return {
    schema_version: "angle-suite.live.raw.v1",
    run_id: input.runId,
    schedule_id: input.scheduleId,
    arm: input.entry.arm,
    task: input.entry.task,
    repeat: input.entry.repeat,
    order_index: input.entry.order_index,
    mode: input.mode,
    status: "blocked",
    reason: input.reason,
    startedAt: input.startedAt,
    endedAt: nowIso(),
    wallMs: 0,
    providerMs: 0,
    localMs: 0,
    foldBlockedMs: 0,
    foldBlockedBuckets: {},
    requests: [],
    folds: [],
    toolCalls: [],
    managerEvents: [],
    transcript: [],
    rawEventsPath: null,
    finalOutput: "",
    errors: [input.reason],
    env: {},
    fixture: {
      commit: f?.commit ?? null,
      expectedCommit: f?.expectedCommit ?? null,
      path: f?.path ?? "",
      verified: f?.verified ?? false,
    },
    caps: input.options.caps,
    model: {
      route: input.modelRoute,
      provider: input.manifest.model.provider,
      id: input.manifest.model.id,
      canonicalRoute: input.manifest.model.canonical_route,
      recordedRoute: null,
    },
    configSummary: {},
    status_final: "blocked",
    extension5: {} as RawLiveRun["extension5"],
    shortening: extractShorteningEvidence({ arm: input.entry.arm, reason: input.reason }),
    waiting: extractWaitingEvidence({ arm: input.entry.arm }),
    seed: input.seed,
  }
}

export function refreshReports(outDir: string, meta: MetaDoc, metrics: RunMetrics[], _manifest?: ManifestDoc): void {
  const schedule = meta.schedule ?? (existsSync(join(outDir, "schedule.json")) ? JSON.parse(readFileSync(join(outDir, "schedule.json"), "utf8")) as ScheduleDoc : { schedule_id: "", order: [] } as unknown as ScheduleDoc)
  writeAnglesRecord(outDir, metrics, schedule)
  writeReport(outDir, meta, metrics)
}

function writeAnglesRecord(outDir: string, metrics: RunMetrics[], schedule: ScheduleDoc): void {
  const perRun = metrics.map((m) => {
    const angles: Record<string, unknown> = {}
    for (const id of ANGLE_IDS) {
      const v = m.angles[id]
      angles[id] = {
        value: v.value,
        unit: v.unit ?? null,
        source: v.source,
        applicable: v.applicable,
        reason: v.reason,
        details: v.details,
      }
    }
    // Phase 4 item 11: per-run schedule_id (own id per repeat run), so an
    // emitted angles.json alone proves which invocation each run belongs to.
    return { run_id: m.run_id, schedule_id: m.schedule_id, task: m.task, arm: m.arm, repeat: m.repeat, order_index: m.order_index, status: m.status, angles }
  })
  const angleNamesCovered = new Set<string>()
  for (const r of perRun) for (const k of Object.keys(r.angles)) angleNamesCovered.add(k)
  writeJsonSync(join(outDir, "angles.json"), {
    schema_version: "angle-suite.live.angles.v1",
    schedule_id: schedule.schedule_id,
    angle_ids: [...ANGLE_IDS],
    angles_emitted: [...angleNamesCovered],
    all_12_emitted: ANGLE_IDS.every((id) => angleNamesCovered.has(id)),
    per_run: perRun,
  })
  writeJsonSync(join(outDir, "metrics.json"), {
    schema_version: "angle-suite.live.metricsdoc.v1",
    runs: metrics,
    aggregate: aggregateAngles(metrics),
  })
}

function aggregateAngles(metrics: RunMetrics[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const groups = new Map<string, RunMetrics[]>()
  for (const m of metrics) {
    const key = `${m.task}#${m.arm}`
    const list = groups.get(key) ?? []
    list.push(m)
    groups.set(key, list)
  }
  for (const [key, list] of groups) {
    const [task, arm] = key.split("#")
    const angles: Record<string, unknown> = {}
    for (const id of Object.keys(list[0]!.angles) as Array<keyof RunMetrics["angles"]>) {
      const vals = list.map((m) => m.angles[id])
      const measured = vals.filter((v) => (v.source === "measured" || v.source === "formula") && v.value !== null)
      const nums = measured.map((v) => v.value as number).sort((a, b) => a - b)
      const med = nums.length === 0 ? null : nums.length % 2 === 1 ? nums[(nums.length - 1) / 2]! : (nums[nums.length / 2 - 1]! + nums[nums.length / 2]!) / 2
      angles[id] = {
        values: vals.map((v) => v.value),
        mean: measured.length > 0 ? measured.reduce((a, v) => a + (v.value ?? 0), 0) / measured.length : null,
        median: med,
        n_measured: measured.length,
        n_runs: vals.length,
        sources: [...new Set(vals.map((v) => v.source))],
      }
    }
    out[key] = { task, arm, runs: list.length, angles }
  }
  return out
}

function writeReport(outDir: string, meta: MetaDoc, metrics: RunMetrics[]): void {
  const lines: string[] = []
  lines.push("# Folder Angle Suite — live tier run report", "")
  lines.push(`- Mode: **${meta.mode}**`)
  lines.push(`- Schedule: \`${meta.schedule_id}\` (order digest \`${meta.schedule.order_digest}\`)`)
  lines.push(`- Model route: \`${meta.model.route}\` (canonical \`${meta.model.canonical_route ?? "n/a"}\`)`)
  lines.push(`- Caps: max tokens ${meta.caps.maxTokens}, max cost USD ${meta.caps.maxCostUsd} (token + dollar caps only; no request cap)`)
  const tokOver = meta.budget_final.tokensUsed > meta.caps.maxTokens
    ? ` (overshot by +${meta.budget_final.tokensUsed - meta.caps.maxTokens} tokens; cap checked between requests/turns, not mid-request)`
    : ""
  lines.push(`- Budget final: requests ${meta.budget_final.requestsUsed}, tokens ${meta.budget_final.tokensUsed}${tokOver}, cost USD ${meta.budget_final.costUsedUsd.toFixed(6)}${meta.budget_final.capHit ? `, cap hit \`${meta.budget_final.capHit}\`` : ""}`)
  lines.push(`- Runs completed: ${meta.stop_report.completed}/${meta.stop_report.total}${meta.stop_report.capped ? ` (stopped at cap; skipped ${meta.stop_report.skipped.length})` : ""}`)
  lines.push("")
  lines.push("## Planned interleaved schedule", "")
  lines.push("| idx | task | repeat | arm |")
  lines.push("|---:|---|---:|---|")
  for (const e of meta.schedule.order) lines.push(`| ${e.order_index} | ${e.task} | ${e.repeat} | ${e.arm} |`)
  lines.push("")
  lines.push("## Per-run 12-angle summary", "")
  lines.push("| run | task | arm | rep | status | latency ms | tokens | cost USD | cache (post-fold) | quality | remembrance | false-recall | folds |")
  lines.push("|---|---|---|---:|---|---:|---:|---:|---|---|---|---:|---|")
  for (const m of metrics) {
    const a = m.angles
    const cacheDetails = (a["cache-preservation"].details ?? {}) as Record<string, unknown>
    const postFold = typeof cacheDetails.turnAfterFoldAverageHitRate === "number"
      ? String(cacheDetails.turnAfterFoldAverageHitRate)
      : "n/a"
    const cacheCell = a["cache-preservation"].value === null ? "n/a" : `${fmt(a["cache-preservation"].value)} (${postFold})`
    lines.push(`| ${m.run_id} | ${m.task} | ${m.arm} | ${m.repeat} | ${m.status} | ${fmt(a.latency.value)} | ${fmt(a.tokens.value)} | ${fmt(a.cost.value)} | ${cacheCell} | ${fmt(a["task-quality"].value)} | ${fmt(a.remembrance.value)} | ${fmt(a["false-recall"].value)} | ${fmt(a["fold-reliability"].value)} |`)
  }
  lines.push("")
  lines.push("## Shortening uses (daemon shortening / D2)")
  lines.push("")
  lines.push("Exact counts and removed tokens are reported only when raw evidence carries them; absent evidence reads `unavailable`, never zero. `partial` means some uses carried exact values and some did not.")
  lines.push("")
  lines.push("| run | task | arm | state | count | chars removed | tokens removed | uses | routes / rows | source |")
  lines.push("|---|---|---|---|---:|---|---|---|---|---|")
  for (const m of metrics) {
    const s = m.shortening
    if (!s) {
      lines.push(`| ${m.run_id} | ${m.task} | ${m.arm} | unavailable | n/a | unavailable | unavailable | n/a | n/a | no shortening record |`)
      continue
    }
    if (!s.applicable) {
      lines.push(`| ${m.run_id} | ${m.task} | ${m.arm} | n/a | n/a | n/a | n/a | n/a | n/a | ${s.reason ?? "control arm"} |`)
      continue
    }
    const count = s.state === "measured" ? String(s.count ?? s.uses.length) : "unavailable"
    const chars = s.charsRemovedState === "exact" ? String(s.charsRemoved) : s.charsRemovedState === "partial" ? `partial (${s.knownCharsSum} known)` : "unavailable"
    const tokens = s.tokensRemovedState === "exact" ? String(s.tokensRemoved) : s.tokensRemovedState === "partial" ? `partial (${s.knownTokensSum} known)` : "unavailable"
    const useDescs = s.uses.length === 0
      ? "n/a"
      : s.uses.map((u) => {
        const parts = [
          u.route ?? null,
          u.row !== null ? `row:${u.row}` : u.seq !== null ? `seq:${u.seq}` : null,
          u.kind ?? null,
          u.markerPresent ? "marker" : null,
          u.retrievalPresent ? "retrieval" : null,
        ].filter((v): v is string => Boolean(v))
        return parts.length > 0 ? parts.join(" ") : "(fields unavailable)"
      }).join("; ").replace(/\|/g, "\\|")
    const src = s.source ?? (s.reason ?? "n/a")
    lines.push(`| ${m.run_id} | ${m.task} | ${m.arm} | ${s.state} | ${count} | ${chars} | ${tokens} | ${s.uses.length} | ${useDescs} | ${String(src).replace(/\|/g, "\\|")} |`)
  }
  lines.push("")
  const shortGroups = new Map<string, { task: string; arm: string; runs: number; measuredRuns: number; countSum: number; exactTokenUses: number; unknownTokenUses: number; exactCharUses: number; unknownCharUses: number; tokenStates: string[] }>()
  for (const m of metrics) {
    const key = `${m.task}#${m.arm}`
    let g = shortGroups.get(key)
    if (!g) {
      g = { task: m.task, arm: m.arm, runs: 0, measuredRuns: 0, countSum: 0, exactTokenUses: 0, unknownTokenUses: 0, exactCharUses: 0, unknownCharUses: 0, tokenStates: [] }
      shortGroups.set(key, g)
    }
    g.runs += 1
    const s = m.shortening
    if (s?.applicable && s.state === "measured") {
      g.measuredRuns += 1
      g.countSum += s.count ?? 0
      g.exactTokenUses += s.exactTokenUses
      g.unknownTokenUses += s.unknownTokenUses
      g.exactCharUses += s.exactCharUses
      g.unknownCharUses += s.unknownCharUses
      g.tokenStates.push(s.tokensRemovedState)
    }
  }
  lines.push("### Shortening uses by task/arm")
  lines.push("")
  lines.push("| task | arm | measured runs | uses (measured runs) | chars exact/unknown uses | tokens exact/unknown uses | token aggregate states |")
  lines.push("|---|---|---:|---:|---|---|---|")
  for (const key of Array.from(shortGroups.keys()).sort()) {
    const g = shortGroups.get(key)!
    lines.push(`| ${g.task} | ${g.arm} | ${g.measuredRuns}/${g.runs} | ${g.measuredRuns > 0 ? g.countSum : "unavailable"} | ${g.exactCharUses}/${g.unknownCharUses} | ${g.exactTokenUses}/${g.unknownTokenUses} | ${g.tokenStates.length > 0 ? g.tokenStates.join(",") : "unavailable"} |`)
  }
  lines.push("")
  lines.push("## Waiting, shortening and duplicate calls per run", "")
  lines.push("Waits come from the folder plugin's admission events. `unavailable` means the run did not measure it, never zero; `n/a` means the arm has no folder admission. Seconds to one decimal. Duplicate cost is the sum of known summary costs.", "")
  lines.push("| run | task | arm | state | turns | turns that waited | waited s | longest wait s | waits over 8 s | limit reached | limit reached but nothing could be sent | lowest answer room at the limit | shortened turns (at the limit) | shortened results | summary calls | duplicate calls | duplicates that answered | duplicate cost USD |")
  lines.push("|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
  for (const m of metrics) {
    const cells = waitingCells(m.waiting)
    lines.push(`| ${m.run_id} | ${m.task} | ${m.arm} | ${cells.join(" | ")} |`)
  }
  lines.push("")
  lines.push("## Arm-level angle medians (measured/formula runs)")
  lines.push("")
  const agg = aggregateAngles(metrics) as Record<string, { task: string; arm: string; runs: number; angles: Record<string, { median: number | null; mean: number | null; n_measured: number; n_runs: number }> }>
  lines.push("| task | arm | runs | quality median (n) | quality mean | latency median ms | tokens median | cost median USD | folds median (n) |")
  lines.push("|---|---|---:|---|---:|---:|---:|---:|---|")
  for (const key of Object.keys(agg).sort()) {
    const g = agg[key]!
    const q = g.angles["task-quality"]!
    const lat = g.angles["latency"]!
    const tok = g.angles["tokens"]!
    const cost = g.angles["cost"]!
    const fold = g.angles["fold-reliability"]!
    lines.push(`| ${g.task} | ${g.arm} | ${g.runs} | ${fmt(q.median)} (${q.n_measured}/${q.n_runs}) | ${fmt(q.mean)} | ${fmt(lat.median)} | ${fmt(tok.median)} | ${fmt(cost.median)} | ${fmt(fold.median)} (${fold.n_measured}/${fold.n_runs}) |`)
  }
  lines.push("")
  lines.push("Angle notes (measured / formula vs unavailable):")
  for (const id of Object.keys(metrics[0]?.angles ?? {})) {
    const vals = metrics.map((m) => m.angles[id as keyof typeof m.angles]?.source ?? "unavailable")
    const nMeasured = vals.filter((v) => v === "measured").length
    const nFormula = vals.filter((v) => v === "formula").length
    const nUnavailable = vals.filter((v) => v === "unavailable").length
    const nNa = vals.length - nMeasured - nFormula - nUnavailable
    const parts: string[] = []
    if (nMeasured > 0) parts.push(nFormula > 0 || nUnavailable > 0 || nNa > 0 ? `measured (${nMeasured}/${vals.length})` : "measured")
    if (nFormula > 0) parts.push(`formula (${nFormula}/${vals.length})`)
    if (nMeasured === 0 && nFormula === 0) parts.push("unavailable")
    else if (nUnavailable > 0 || nNa > 0) parts.push(`${nUnavailable + nNa} unavailable/not applicable`)
    lines.push(`- **${id}**: ${parts.join(", ")}`)
  }
  lines.push("")
  lines.push("## Diagnostic coverage (extension5 fields; unpopulated means unavailable in raw evidence)")
  const diags = metrics.map((m) => m.extension5?.diagnostics).filter((d): d is NonNullable<typeof d> => !!d)
  const countTrue = (k: "plugin_estimate_populated" | "daemon_chars4_populated" | "notice_walls_populated" | "floor_populated") => diags.filter((d) => d[k]).length
  lines.push(`- plugin_estimate_tokens populated: ${countTrue("plugin_estimate_populated")}/${metrics.length} runs`)
  lines.push(`- daemon_chars4_tokens populated: ${countTrue("daemon_chars4_populated")}/${metrics.length} runs`)
  lines.push(`- notice-wall evidence populated: ${countTrue("notice_walls_populated")}/${metrics.length} runs${countTrue("notice_walls_populated") === 0 ? " (no notice-wall evidence captured; notice/wall inference remains unverified and is not treated as evidence)" : ""}`)
  lines.push(`- floor composition populated: ${countTrue("floor_populated")}/${metrics.length} runs${countTrue("floor_populated") === 0 ? " (floor fields unavailable in raw evidence)" : ""}`)
  lines.push(`- peak context/growth: derived from recorded provider request usage where requests exist (measured); no other raw event safely adds hidden context.`)
  if (diags.length === 0) lines.push(`- diagnostic markers unavailable for ${metrics.length} run(s) (extension5 diagnostics not present)`)
  lines.push("")
  lines.push("## Stop report", "")
  lines.push("```json")
  lines.push(JSON.stringify(meta.stop_report, null, 2))
  lines.push("```")
  if (meta.warnings.length > 0) {
    lines.push("", "## Warnings", "")
    for (const w of meta.warnings) lines.push(`- ${w}`)
  }
  if (meta.evidence_notes.length > 0) {
    lines.push("", "## Evidence notes", "")
    for (const n of meta.evidence_notes) lines.push(`- ${n}`)
  }
  lines.push("")
  lines.push("Secrets: never logged; generated clean env configs and logs are redacted; credential values excluded from evidence.")
  writeTextSync(join(outDir, "report.md"), lines.join("\n") + "\n")
}

/** The 15 data cells of the waiting row: state first, then the counts. */
function waitingCells(w: RunMetrics["waiting"]): string[] {
  const cells = 15
  if (!w.applicable) return Array.from({ length: cells }, () => "n/a")
  if (w.state !== "measured") return Array.from({ length: cells }, () => "unavailable")
  const num = (v: number | null): string => (v === null ? "unavailable" : String(v))
  const sec = (ms: number | null): string => (ms === null ? "unavailable" : (ms / 1000).toFixed(1))
  return [
    "measured",
    num(w.turns),
    num(w.waitedTurns),
    sec(w.waitedMs),
    sec(w.longestWaitMs),
    num(w.over8sTurns),
    num(w.limitReached),
    num(w.limitNotSent),
    // `?? null`: a record written before the field has no value here, and reads as unavailable.
    num(w.lowestAnswerTokens ?? null),
    `${num(w.shortenedTurns)} (${num(w.shortenedTurnsAtLimit)} at limit)`,
    num(w.shortenedResults),
    num(w.summaryCalls),
    num(w.duplicateCalls),
    num(w.duplicateAnswered),
    w.duplicateCostUsd === null ? "unavailable" : w.duplicateCostUsd.toFixed(6),
  ]
}

function fmt(v: number | null | undefined): string {
  if (v === null || v === undefined) return "n/a"
  return Number.isInteger(v) ? String(v) : v.toFixed(4)
}
