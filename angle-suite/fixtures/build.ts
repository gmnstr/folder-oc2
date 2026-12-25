// Safety: dry-run by default. Materialises a fixture repository only with --apply,
// only into a fresh directory beneath /tmp/work/. It never deletes or overwrites
// existing paths and never modifies the fixture sources or the Vault repository.
//
// Deterministic fixture-repo builder for the Folder Angle Suite.
//
// Usage:
//   bun angle-suite/fixtures/build.ts --task long-coding --out /tmp/work/angle-fixtures/build-a
//   bun angle-suite/fixtures/build.ts --task long-coding --out /tmp/work/angle-fixtures/build-a --apply
//
// The fixture source under angle-suite/fixtures/<task>/ is plain disk files
// (repo/ holds the committed tree; staged/ is an optional overlay copied and
// staged after the commit). Fixed author/committer identity, dates, branch,
// commit message, file modes, and an empty init template make the commit hash
// repeatable across independent builds on the same machine.

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

type FixtureConfig = {
  task: string;
  commitMessage: string;
  authorName: string;
  authorEmail: string;
  authorDate: string;
  staged?: boolean;
  stagedDescription?: string;
};

const HERE = dirname(new URL(import.meta.url).pathname);
const FIXTURES_ROOT = HERE;
const SCRATCH_ROOT = "/tmp/work/";

function die(message: string): never {
  console.error(`build-fixture: ${message}`);
  process.exit(2);
}

function parseArgs(argv: string[]): { task: string | null; out: string | null; apply: boolean; help: boolean } {
  let task: string | null = null;
  let out: string | null = null;
  let apply = false;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--apply") apply = true;
    else if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--task") {
      task = argv[++i] ?? null;
      if (!task) die("--task needs a value");
    } else if (arg.startsWith("--task=")) task = arg.slice("--task=".length);
    else if (arg === "--out") {
      out = argv[++i] ?? null;
      if (!out) die("--out needs a value");
    } else if (arg.startsWith("--out=")) out = arg.slice("--out=".length);
    else die(`unknown argument: ${arg}`);
  }
  return { task, out, apply, help };
}

function listFilesSorted(root: string, rel = ""): string[] {
  const dir = join(root, rel);
  const out: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name === ".git") die(`fixture source must not contain nested .git: ${join(dir, entry.name)}`);
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFilesSorted(root, childRel));
    else if (entry.isFile()) out.push(childRel);
    else die(`unsupported fixture entry (not a regular file or directory): ${join(root, childRel)}`);
  }
  return out;
}

function loadConfig(task: string): FixtureConfig {
  const configPath = join(FIXTURES_ROOT, task, "fixture.json");
  if (!existsSync(configPath)) die(`missing fixture config: ${configPath}`);
  const raw = JSON.parse(readFileSync(configPath, "utf8")) as Partial<FixtureConfig>;
  if (!raw.task || raw.task !== task) die(`fixture.json task mismatch for ${task}`);
  if (!raw.commitMessage || !raw.authorName || !raw.authorEmail || !raw.authorDate) {
    die(`fixture.json missing commit metadata for ${task}`);
  }
  return raw as FixtureConfig;
}

function writeFileCopy(srcRoot: string, destRoot: string, rel: string): void {
  const src = join(srcRoot, rel);
  const dest = join(destRoot, rel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  const mode = statSync(src).mode & 0o111 ? 0o755 : 0o644;
  chmodSync(dest, mode);
}

function git(out: string, args: string[], env: Record<string, string>, label: string): string {
  const result = spawnSync("git", ["-C", out, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    die(`${label} failed (exit ${result.status}): ${result.stderr || result.stdout}`);
  }
  return (result.stdout ?? "").trim();
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: bun angle-suite/fixtures/build.ts --task <task-id> --out <fresh-dir-under-/tmp/work> [--apply]");
    return;
  }
  if (!args.task) die("--task is required");
  if (!args.out) die("--out is required");

  const config = loadConfig(args.task);
  const sourceRoot = join(FIXTURES_ROOT, config.task, "repo");
  if (!existsSync(sourceRoot)) die(`missing fixture repo source: ${sourceRoot}`);
  const repoFiles = listFilesSorted(sourceRoot);
  if (repoFiles.length === 0) die(`fixture repo source is empty: ${sourceRoot}`);

  const stagedRoot = join(FIXTURES_ROOT, config.task, "staged");
  const hasStagedDir = existsSync(stagedRoot);
  const stagedFiles = hasStagedDir ? listFilesSorted(stagedRoot) : [];
  if (config.staged && stagedFiles.length === 0) die(`fixture ${config.task} declares staged change but staged/ is empty`);

  const out = resolve(args.out);
  if (!out.startsWith(SCRATCH_ROOT)) die(`--out must be beneath ${SCRATCH_ROOT} (got ${out})`);

  const plan = {
    task: config.task,
    out,
    apply: args.apply,
    commitMessage: config.commitMessage,
    pinnedDate: config.authorDate,
    repoFiles: repoFiles.length,
    stagedFiles: stagedFiles.length,
    stagedDescription: config.stagedDescription ?? null,
  };

  if (!args.apply) {
    console.log(JSON.stringify({ mode: "dry-run", ...plan }, null, 2));
    return;
  }

  if (existsSync(out)) die(`refusing to reuse existing path; start a fresh directory: ${out}`);
  mkdirSync(out, { recursive: true });

  for (const rel of repoFiles) writeFileCopy(sourceRoot, out, rel);

  const env: Record<string, string> = {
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
  };
  const common = [
    "-c", "core.hooksPath=/dev/null",
    "-c", "core.autocrlf=false",
    "-c", "core.filemode=false",
    "-c", "commit.gpgsign=false",
    "-c", "tag.gpgsign=false",
    "-c", "init.defaultBranch=main",
  ];

  const init = spawnSync("git", [...common, "init", "-q", "--template=", "-b", "main", out], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (init.status !== 0) die(`git init failed (exit ${init.status}): ${init.stderr || init.stdout}`);

  // Add explicit paths only; no directory adds and no `git add -A`.
  git(out, [...common, "add", "--", ...repoFiles], env, "git add");
  git(out, [...common, "commit", "-q", "--no-gpg-sign", "-m", config.commitMessage], env, "git commit");
  const commit = git(out, ["rev-parse", "HEAD"], env, "git rev-parse");

  let stagedList: string[] = [];
  if (stagedFiles.length > 0) {
    for (const rel of stagedFiles) writeFileCopy(stagedRoot, out, rel);
    git(out, [...common, "add", "--", ...stagedFiles], env, "git add -- staged");
    stagedList = git(out, ["diff", "--cached", "--name-only"], env, "git diff --cached")
      .split("\n")
      .filter(Boolean)
      .sort();
  }

  console.log(
    JSON.stringify(
      {
        mode: "applied",
        task: config.task,
        out,
        branch: git(out, ["symbolic-ref", "--short", "HEAD"], env, "git branch"),
        commit,
        commitMessage: config.commitMessage,
        repoFiles: repoFiles.length,
        stagedFiles: stagedList.length,
        stagedPaths: stagedList,
      },
      null,
      2,
    ),
  );
}

main();
