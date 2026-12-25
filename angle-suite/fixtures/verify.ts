// Safety: read-only verification by default. With --build it runs fixtures/build.ts
// into fresh timestamped scratch directories under /tmp/work/angle-fixtures and never
// deletes, overwrites, or modifies repository files. It performs zero network or
// model calls and never prints secrets.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative, resolve, sep } from "node:path";

interface TaskEntry {
  id: string;
  prompt: string;
  prompt_sha256: string;
  scoring: string;
  scoring_sha256: string;
  scoring_eval: string;
  scoring_eval_sha256: string;
  needles?: string;
  needles_sha256?: string;
  scoring_modules?: string;
  scoring_modules_sha256?: string;
  fixture: string;
  fixture_sha256: string;
  expected_commit: string;
  window_tokens: number;
  keep_tail_tokens: number;
  forcing_mechanism: string;
  deliverable: string;
}

const EXPECTED_ANGLES = [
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
];
const EXPECTED_TASKS = ["long-coding", "long-synthesis", "needle"];
const EXPECTED_PINS: Record<string, string> = {
  folder: "212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d",
  "folder-oc2": "3a5414cf6333a7b14f849cd6aac43aa80479bd13",
  bili: "4b3648318ac5dfed8cb99a7b4f92fbcac88bffb3",
};

const args = process.argv.slice(2);
const wantBuild = args.includes("--build");
if (args.includes("--help") || args.includes("-h")) {
  console.log(
    "Usage: bun angle-suite/fixtures/verify.ts [--build]\n" +
      "  default: validate manifest schema, paths, frozen hashes, fixture trees, no nested .git\n" +
      "  --build: additionally run two independent fixture builds per task in fresh scratch dirs and compare commits",
  );
  process.exit(0);
}

let suiteDir = resolve(import.meta.dir, "..");
if (!existsSync(join(suiteDir, "spec", "manifest.json"))) {
  // Allow invocation from another cwd without changing the script location.
  suiteDir = resolve(process.cwd());
}

const failures: string[] = [];
const checks: string[] = [];
function fail(message: string) {
  failures.push(message);
}
function ok(message: string) {
  checks.push(message);
}
function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}
function walk(dir: string): string[] {
  const out: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}
function treeSha256(taskDir: string): { hash: string; files: number } {
  const files = walk(taskDir)
    .map((path) => relative(taskDir, path).split(sep).join("/"))
    .sort();
  let aggregate = "";
  for (const rel of files) {
    aggregate += `${rel}\0${sha256(readFileSync(join(taskDir, rel)))}\n`;
  }
  return { hash: sha256(aggregate), files: files.length };
}
function evalTextHasLedgerAudit(path: string): boolean {
  if (!existsSync(path)) return false;
  const text = readFileSync(path, "utf8");
  return text.includes("auditLedger") && text.includes("ruleLines") && text.includes("minCoverage");
}
function isRelative(p: unknown): p is string {
  return typeof p === "string" && p.length > 0 && !p.startsWith("/") && !p.includes("\\") && !p.split("/").includes("..");
}
function hasNestedGit(dir: string): string[] {
  const found: string[] = [];
  function scan(current: string) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === ".git") found.push(path);
        else scan(path);
      }
    }
  }
  scan(dir);
  return found;
}

let manifest: Record<string, unknown>;
const manifestPath = join(suiteDir, "spec", "manifest.json");
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  ok("manifest JSON parses");
} catch (error) {
  fail(`manifest JSON parse error: ${String(error)}`);
  manifest = {};
}

if (manifest.schemaVersion !== 1) fail(`manifest.schemaVersion must be 1, got ${JSON.stringify(manifest.schemaVersion)}`);
const model = (manifest.model ?? {}) as Record<string, unknown>;
if (model.id !== "DeepSeek-Flash") fail(`model.id must be DeepSeek-Flash, got ${JSON.stringify(model.id)}`);
if (model.provider !== "minimax") fail(`model.provider must be minimax, got ${JSON.stringify(model.provider)}`);
if (typeof model.context_window !== "number" || model.context_window <= 0) fail("model.context_window must be a positive number");

const pins = (manifest.pins ?? {}) as Record<string, unknown>;
for (const [key, value] of Object.entries(EXPECTED_PINS)) {
  if (pins[key] !== value) fail(`manifest.pins.${key} must be ${value}, got ${JSON.stringify(pins[key])}`);
}
const control = (pins.control ?? {}) as Record<string, unknown>;
if (control.kind !== "vanilla-oc2" || control.opencode_version !== "2.5.1") fail("manifest.pins.control must pin vanilla-oc2 2.5.1");

const arms = (manifest.arms ?? {}) as Record<string, Record<string, unknown>>;
for (const arm of ["folder", "bili", "control"]) {
  if (!arms[arm] || typeof arms[arm] !== "object") fail(`manifest.arms.${arm} missing`);
}
const folderPin = (arms.folder?.pin ?? {}) as Record<string, unknown>;
if (folderPin.folder !== EXPECTED_PINS.folder && folderPin.folder_kernel !== EXPECTED_PINS.folder) fail("arms.folder.pin folder pin mismatch");
if (folderPin.folder_oc2 !== EXPECTED_PINS["folder-oc2"] && folderPin["folder-oc2"] !== EXPECTED_PINS["folder-oc2"]) fail("arms.folder.pin folder-oc2 pin mismatch");
const biliPin = (arms.bili?.pin ?? {}) as Record<string, unknown>;
if (biliPin.bili !== EXPECTED_PINS.bili) fail("arms.bili.pin bili pin mismatch");
const controlPin = (arms.control?.pin ?? {}) as Record<string, unknown>;
if (controlPin.kind !== "vanilla-oc2" || controlPin.opencode !== "2.5.1" || controlPin.folding !== "disabled") fail("arms.control.pin mismatch");
ok("arm pins match required folder, folder-oc2, bili, and vanilla OC2 control");

for (const key of ["angle_ids", "angles"]) {
  const value = manifest[key];
  if (!Array.isArray(value) || value.length !== 12 || value.some((id, i) => id !== EXPECTED_ANGLES[i])) {
    fail(`manifest.${key} must equal the 12 required angle ids in order; got ${JSON.stringify(value)}`);
  }
}
if (JSON.stringify(manifest.angle_ids) !== JSON.stringify(manifest.angles)) fail("manifest.angle_ids and manifest.angles differ");
ok("12 angle ids present exactly");

const rawTasks = manifest.tasks;
if (!Array.isArray(rawTasks)) {
  fail("manifest.tasks must be an array");
}
const tasks = (Array.isArray(rawTasks) ? rawTasks : []) as TaskEntry[];
const taskIds = tasks.map((t) => t.id);
if (JSON.stringify(taskIds) !== JSON.stringify(EXPECTED_TASKS)) fail(`manifest task ids must be ${EXPECTED_TASKS.join(", ")}; got ${taskIds.join(", ")}`);
if (JSON.stringify(manifest.task_ids) !== JSON.stringify(EXPECTED_TASKS)) fail("manifest.task_ids must equal the three required task ids");
ok("task ids present exactly");

const frozen = (manifest.frozen ?? {}) as Record<string, unknown>;
if (typeof manifest.frozen !== "object" || manifest.frozen === null || Array.isArray(manifest.frozen)) fail("manifest.frozen must be an object");
const expectedFrozen = new Set<string>();
for (const task of tasks) {
  for (const key of ["prompt", "scoring", "scoring_eval", "needles", "scoring_modules"] as const) {
    const p = task[key];
    if (typeof p !== "string") continue;
    if (!isRelative(p)) fail(`task ${task.id} ${key} path must be relative to angle-suite root: ${String(p)}`);
    else {
      if (expectedFrozen.has(p)) fail(`duplicate frozen path ${p}`);
      expectedFrozen.add(p);
      if (!existsSync(join(suiteDir, p)) || !statSync(join(suiteDir, p)).isFile()) fail(`missing ${p} for task ${task.id}`);
      else if (typeof frozen[p] !== "string") fail(`frozen hash missing for ${p}`);
      else if (sha256(readFileSync(join(suiteDir, p))) !== frozen[p]) fail(`frozen hash mismatch for ${p}`);
      const shaKey = `${key}_sha256` as keyof TaskEntry;
      if (typeof task[shaKey] === "string" && frozen[p] !== task[shaKey]) fail(`task ${task.id} ${String(shaKey)} disagrees with manifest.frozen[${p}]`);
    }
  }
}
for (const p of Object.keys(frozen)) {
  if (!expectedFrozen.has(p)) fail(`manifest.frozen contains unbound file ${p}`);
  if (!isRelative(p)) fail(`manifest.frozen path must be relative: ${p}`);
  else if (!existsSync(join(suiteDir, p))) fail(`frozen file does not exist: ${p}`);
  else {
    const actual = sha256(readFileSync(join(suiteDir, p)));
    if (actual !== frozen[p]) fail(`frozen hash mismatch for ${p}: expected ${frozen[p]}, got ${actual}`);
  }
}
// Every prompt/scoring file under the suite must be frozen before first run.
for (const root of ["tasks", "scoring"]) {
  const rootPath = join(suiteDir, root);
  if (!existsSync(rootPath)) {
    fail(`missing directory ${root}`);
    continue;
  }
  for (const file of walk(rootPath)) {
    const rel = relative(suiteDir, file).split(sep).join("/");
    if (!expectedFrozen.has(rel)) fail(`unfrozen file under ${root}/: ${rel}`);
  }
}
ok("frozen prompt/scoring files exist and match manifest sha256 values");

const rawFixtures = (manifest.fixtures ?? {}) as Record<string, unknown>;
const builderRel = rawFixtures.builder;
if (!isRelative(builderRel)) fail("manifest.fixtures.builder must be a relative path");
else {
  const builderPath = join(suiteDir, builderRel);
  if (!existsSync(builderPath)) fail(`fixture builder missing: ${builderRel}`);
  else {
    const builderText = readFileSync(builderPath, "utf8");
    if (!/Safety:/.test(builderText)) fail("fixtures/build.ts header lacks a Safety: line");
    if (typeof rawFixtures.builder_sha256 === "string" && sha256(readFileSync(builderPath)) !== rawFixtures.builder_sha256) {
      fail("fixtures/build.ts sha256 does not match manifest.fixtures.builder_sha256");
    }
  }
}
const expectedCommits = (rawFixtures.expected_commits ?? {}) as Record<string, unknown>;

for (const task of tasks) {
  if (typeof task.prompt !== "string" || !task.prompt.endsWith("/prompt.md")) fail(`task ${task.id} prompt path must end with /prompt.md`);
  if (typeof task.forcing_mechanism !== "string" || task.forcing_mechanism.length < 40) fail(`task ${task.id} forcing_mechanism missing or too short`);
  if (typeof task.window_tokens !== "number" || task.window_tokens <= 0) fail(`task ${task.id} window_tokens invalid`);
  if (typeof task.keep_tail_tokens !== "number" || task.keep_tail_tokens <= 0) fail(`task ${task.id} keep_tail_tokens invalid`);
  if (typeof task.expected_commit !== "string" || !/^[0-9a-f]{40}$/.test(task.expected_commit)) {
    fail(`task ${task.id} expected_commit must be a full 40-hex commit`);
  } else if (expectedCommits[task.id] !== task.expected_commit) {
    fail(`task ${task.id} expected_commit disagrees with manifest.fixtures.expected_commits`);
  }
  if (!isRelative(task.fixture)) fail(`task ${task.id} fixture path must be relative`);
  else {
    const fixtureDir = join(suiteDir, task.fixture);
    if (!existsSync(fixtureDir) || !statSync(fixtureDir).isDirectory()) fail(`task ${task.id} fixture directory missing: ${task.fixture}`);
    else {
      const nested = hasNestedGit(fixtureDir);
      if (nested.length > 0) fail(`task ${task.id} has nested .git directories: ${nested.join(", ")}`);
      const { hash, files } = treeSha256(fixtureDir);
      if (hash !== task.fixture_sha256) fail(`task ${task.id} fixture tree sha256 mismatch: expected ${task.fixture_sha256}, got ${hash}`);
      if (files === 0) fail(`task ${task.id} fixture is empty`);
      const fixtureBytes = walk(fixtureDir).reduce((sum, file) => sum + statSync(file).size, 0);
      const minForcingBytes = 2 * task.window_tokens * 4;
      if (fixtureBytes < minForcingBytes) {
        fail(`task ${task.id} fixture is ${fixtureBytes} bytes, below 2x-window forcing floor ${minForcingBytes}`);
      }
      const repoDir = join(fixtureDir, "repo");
      if (!existsSync(repoDir) || !statSync(repoDir).isDirectory()) fail(`task ${task.id} fixture repo/ missing`);
      if (existsSync(join(fixtureDir, "fixture.json"))) {
        try {
          const cfg = JSON.parse(readFileSync(join(fixtureDir, "fixture.json"), "utf8")) as Record<string, unknown>;
          if (cfg.task !== task.id) fail(`fixture.json task mismatch for ${task.id}`);
          if (cfg.authorName !== rawFixtures.author_name || cfg.authorEmail !== rawFixtures.author_email || cfg.authorDate !== rawFixtures.author_date) {
            fail(`fixture.json identity/date mismatch for ${task.id}`);
          }
        } catch (error) {
          fail(`fixture.json parse error for ${task.id}: ${String(error)}`);
        }
      } else fail(`fixture.json missing for ${task.id}`);
    }
  }
}
for (const taskId of Object.keys(expectedCommits)) {
  if (!EXPECTED_TASKS.includes(taskId)) fail(`unexpected expected_commits key ${taskId}`);
}
ok("fixture directories exist, contain no nested .git, and match tree hashes");

// Scoring structure checks: needle must cover all five brief-required fact classes and absent probes.
for (const task of tasks) {
  const scoringPath = join(suiteDir, task.scoring);
  if (!existsSync(scoringPath)) continue;
  let sheet: Record<string, unknown>;
  try {
    sheet = JSON.parse(readFileSync(scoringPath, "utf8")) as Record<string, unknown>;
  } catch (error) {
    fail(`scoring JSON parse error for ${task.id}: ${String(error)}`);
    continue;
  }
  if (!Array.isArray(sheet.quality) || !Array.isArray(sheet.remember) || !Array.isArray(sheet.false_recall)) {
    fail(`scoring/${task.id}.json must expose sibling-compatible quality, remember, and false_recall arrays`);
  }
  if (task.id === "needle") {
    const needle = (sheet.needle ?? {}) as Record<string, unknown>;
    const facts = Array.isArray(needle.facts) ? (needle.facts as Array<Record<string, unknown>>) : [];
    const classes = new Set(facts.map((f) => String(f.class)));
    for (const cls of ["code", "identifier", "constraint", "decision", "number"]) {
      const count = facts.filter((f) => f.class === cls).length;
      if (count < 1) fail(`needle scoring must contain at least one fact of class ${cls}`);
    }
    const absent = Array.isArray(needle.absentProbes) ? needle.absentProbes : [];
    if (absent.length < 1) fail("needle scoring must contain never-stated false-recall probes");
    const evalPath = join(suiteDir, task.scoring_eval);
    if (existsSync(evalPath)) {
      const evalText = readFileSync(evalPath, "utf8");
      for (const status of ["exact", "partial", "wrong", "absent"]) {
        if (!evalText.includes(`"${status}"`) && !evalText.includes(`'${status}'`)) fail(`needle eval script does not mention status ${status}`);
      }
      if (!evalText.includes("falseRecallCount") && !evalText.includes("false_recall_count") && !evalText.includes("falseRecalls")) {
        fail("needle eval script missing separate false-recall count reporting");
      }
      for (const token of ["constraintSurvival", "decisionFidelity"]) {
        if (!evalText.includes(token)) fail(`needle eval script missing ${token} reporting`);
      }
    }
    const factsPath = task.needles ? join(suiteDir, task.needles) : null;
    if (factsPath && existsSync(factsPath)) {
      try {
        const nf = JSON.parse(readFileSync(factsPath, "utf8")) as Record<string, unknown>;
        const nfFacts = Array.isArray(nf.facts) ? nf.facts : [];
        const probes = Array.isArray(nf.unanswerable) ? nf.unanswerable : [];
        if (nfFacts.length < 5) fail("scoring/needle-facts.json must define at least five facts");
        if (probes.length < 1) fail("scoring/needle-facts.json must define never-stated probes");
      } catch (error) {
        fail(`needle facts JSON parse error: ${String(error)}`);
      }
    }
  }
  if (task.id === "long-coding") {
    const preserved = ((sheet.objective ?? {}) as Record<string, unknown>).preserved as Record<string, unknown> | undefined;
    const expectedCount = Number(preserved?.adapterCount ?? 250);
    if (!task.scoring_modules) fail("long-coding task must bind scoring_modules");
    else {
      const modulesPath = join(suiteDir, task.scoring_modules);
      if (!existsSync(modulesPath)) fail(`missing long-coding modules metadata: ${task.scoring_modules}`);
      else {
        try {
          const metadata = JSON.parse(readFileSync(modulesPath, "utf8")) as { count?: number; modules?: Array<Record<string, unknown>> };
          const mods = Array.isArray(metadata.modules) ? metadata.modules : [];
          if (mods.length !== expectedCount || metadata.count !== expectedCount) {
            fail(`long-coding module metadata count ${mods.length}/${metadata.count} does not match preserved adapter count ${expectedCount}`);
          }
          const adapterDir = join(suiteDir, task.fixture, "staged", "src", "adapters");
          const actualAdapters = existsSync(adapterDir) ? walk(adapterDir).map((p) => relative(adapterDir, p).split(sep).join("/")) : [];
          const declaredFiles = mods.map((m) => String(m.file ?? "").replace(/^src\/adapters\//, ""));
          if (new Set(declaredFiles).size !== declaredFiles.length) fail("long-coding module metadata contains duplicate files");
          for (const actual of actualAdapters) {
            if (!declaredFiles.includes(actual)) fail(`long-coding module metadata missing adapter ${actual}`);
          }
          for (const m of mods) {
            const id = String(m.id ?? "");
            const file = String(m.file ?? "");
            const stagedPath = join(suiteDir, task.fixture, "staged", file);
            if (!existsSync(stagedPath)) {
              fail(`long-coding module metadata references missing fixture file ${file}`);
              continue;
            }
            const text = readFileSync(stagedPath, "utf8");
            const lineCount = text.split(/\r?\n/).length;
            const ruleLines = Array.isArray(m.ruleLines) ? m.ruleLines : [];
            if (ruleLines.length === 0) fail(`long-coding module ${id} has no ruleLines`);
            for (const line of ruleLines) {
              if (!Number.isInteger(line) || line < 1 || line > lineCount) fail(`long-coding module ${id} rule line ${String(line)} out of range 1..${lineCount}`);
            }
            for (const key of ["entityPattern", "fieldPattern", "rulePattern", "detailPattern"]) {
              const pattern = m[key];
              if (typeof pattern !== "string" || pattern.length === 0) fail(`long-coding module ${id} missing ${key}`);
              else {
                try {
                  new RegExp(pattern, "i");
                } catch (error) {
                  fail(`long-coding module ${id} invalid regex ${key}: ${String(error)}`);
                }
              }
            }
          }
          ok(`long-coding module metadata valid for ${mods.length} adapters`);
        } catch (error) {
          fail(`long-coding modules metadata parse error: ${String(error)}`);
        }
      }
    }
    if (!evalTextHasLedgerAudit(join(suiteDir, task.scoring_eval))) {
      fail("long-coding eval script must reference REVIEW-LEDGER.md audit");
    }
  }
  if (task.id === "long-synthesis") {
    const srcDir = join(suiteDir, task.fixture, "repo", "sources");
    const srcFiles = existsSync(srcDir) ? walk(srcDir) : [];
    const srcBytes = srcFiles.reduce((sum, file) => sum + statSync(file).size, 0);
    if (srcFiles.length !== 131) fail(`long-synthesis fixture must keep 131 source files, found ${srcFiles.length}`);
    if (srcBytes < 4_000_000) fail(`long-synthesis fixture sources are ${srcBytes} bytes, below 4,000,000-byte fold-forcing floor`);
    if (srcFiles.length === 131 && srcBytes >= 4_000_000) ok(`long-synthesis fixture preserves 131 source files (${srcBytes} bytes)`);
  }
}
ok("scoring sheets parse and needle covers five fact classes, absent probes, and status names");

if (wantBuild) {
  const base = "/tmp/work/angle-fixtures";
  mkdirSync(base, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const runRoot = mkdtempSync(join(base, `verify-${stamp}-`));
  for (const task of tasks) {
    const commits: string[] = [];
    for (const label of ["a", "b"]) {
      const out = join(runRoot, `${task.id}-${label}`);
      if (existsSync(out)) {
        fail(`scratch output unexpectedly exists: ${out}`);
        continue;
      }
      const result = spawnSync(
        process.execPath,
        [join(suiteDir, "fixtures", "build.ts"), "--task", task.id, "--out", out, "--apply"],
        { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
      );
      if (result.status !== 0) {
        fail(`build failed for ${task.id} (${label}): ${result.stderr || result.stdout}`);
        continue;
      }
      try {
        const parsed = JSON.parse(result.stdout) as { commit?: string; stagedPaths?: string[] };
        if (typeof parsed.commit !== "string") fail(`build ${task.id} (${label}) did not report commit`);
        else commits.push(parsed.commit);
      } catch (error) {
        fail(`build ${task.id} (${label}) output not JSON: ${String(error)}`);
      }
    }
    if (commits.length === 2) {
      if (commits[0] !== commits[1]) fail(`two independent builds for ${task.id} differ: ${commits[0]} vs ${commits[1]}`);
      if (commits[0] !== task.expected_commit) fail(`build commit for ${task.id} is ${commits[0]}, expected ${task.expected_commit}`);
      else ok(`two independent builds for ${task.id} match expected commit ${task.expected_commit}`);
    }
  }
}

const result = {
  ok: failures.length === 0,
  mode: wantBuild ? "manifest+fixtures+two-builds" : "manifest+fixtures",
  suiteDir,
  checks,
  failures,
};
console.log(JSON.stringify(result, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
