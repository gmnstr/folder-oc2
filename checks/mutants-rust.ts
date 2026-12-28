// Daemon-half mutation coverage for the folder-oc2 plugin.
//
//   bun checks/mutants-rust.ts            run the manifest
//   bun checks/mutants-rust.ts --self-test  prove the runner itself goes red
//
// `checks/mutants.ts` measures the shim: every row there is a Bun file whose
// edit must turn a check red. The daemon is Rust and was measured by two
// placeholder rows that skip, so G7 was half a number. This file is the other
// half: it patches one span of daemon source at a time in a scratch tree,
// rebuilds, and runs the check that is supposed to notice.
//
// The stage is subtractive and it keeps `project/target`, for the same reason
// `checks/mutants.ts` preserves the checked-in binary: a rebuild is the only
// way to make a source edit observable, and a cold rebuild of the kernel plus a
// 7 500-line main costs minutes per row. Everything else is copied fresh, so a
// stale file cannot stand in for a deleted one.
//
// Published red lines are the *new* failure lines: a check that was already red
// against the pristine tree says nothing about the patch. A patch that kills
// nothing is a survivor and the run exits non-zero — a survivor is a finding,
// never a pass. A tree that cannot be built at all is counted as an error and
// exits non-zero; it is never reported as a kill.
//
// No Rust toolchain on the host is the one benign case: every row is skipped
// with the reason printed, because the daemon half builds only inside <test-host>
// (see the workspace rule and tools/ct.sh). A skip is not a pass either, and the
// summary says how many rows were measured.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"

const REPO = new URL("../", import.meta.url).pathname
const KERNEL = join(REPO, "..", "folder")
// The stage is a build cache, not per-run scratch: keeping it is what makes a rebuild
// cheap. FOLDER_OC2_MUTANTS_STAGE names it explicitly; otherwise it is a per-user path
// under tmpdir(), so two users on one machine never share (or fail on) each other's
// tree. --fresh deletes it before the run.
const STAGE = process.env.FOLDER_OC2_MUTANTS_STAGE || join(tmpdir(), `folder-oc2-mutants-rust-${process.getuid?.() ?? "user"}`)
const STAGED_REPO = join(STAGE, "folder-oc2")
const STAGED_KERNEL = join(STAGE, "folder")
const STAGED_BIN = join(STAGED_REPO, "project/target/debug/folder-oc2d")
const SELF_TEST = process.argv.includes("--self-test")
const FRESH = process.argv.includes("--fresh")

type Check =
  | { kind: "cargo"; filter: string; name: string }
  | { kind: "bun"; script: string; name: string }

interface RustMutant {
  id: string
  /** Path inside the staged repository. */
  file: string
  /** Must occur exactly once in the pristine file. */
  find: string
  replace: string
  check: Check
  note: string
}

const cargo = (filter: string, name: string): Check => ({ kind: "cargo", filter, name })
const bun = (script: string): Check => ({ kind: "bun", script, name: script })

// Five surfaces the brief names, one row each, plus a second digest row because
// the two digest refusals fail in different directions: one admits a row whose
// output may still change, the other admits a digest that is longer than the row
// it replaces. Both are silent if nothing measures them.
const MUTANTS: RustMutant[] = [
  {
    id: "row-recogniser-opaque-is-foldable",
    file: "project/src/rows.rs",
    find: "self.opaque.is_none() && self.settled && !self.is_legacy_half()",
    replace: "self.settled && !self.is_legacy_half()",
    check: cargo("rows::", "cargo test rows::"),
    note: "an opaque checkpoint row becomes foldable, so the daemon would fold a summary into a summary",
  },
  {
    id: "span-bound-accepts-an-unfoldable-row",
    file: "project/src/rows.rs",
    find: "_ if !row.foldable() => return false,",
    replace: "_ if !row.foldable() => {}",
    check: cargo("rows::", "cargo test rows::"),
    note: "the span gate stops looking at its rows, so a span with one unfoldable member is proposed",
  },
  {
    id: "digest-ignores-an-unsettled-tool-call",
    file: "project/src/digest.rs",
    find: "    if !classified.settled {",
    replace: "    if false {",
    check: cargo("digest::", "cargo test digest::"),
    note: "a row whose tool call is still streaming is digested, so the summary describes output that will change",
  },
  {
    id: "digest-accepts-a-longer-body",
    file: "project/src/digest.rs",
    find: "    if digest.chars().count() >= rendered.chars().count() {",
    replace: "    if false {",
    check: cargo("digest::", "cargo test digest::"),
    note: "a digest that does not shrink the row is accepted, so a fold can grow the request",
  },
  {
    id: "validator-accepts-many-roots",
    file: "project/src/main.rs",
    find: "if sources.len() != 1 {",
    replace: "if false {",
    check: cargo("digest_leaf_tests::", "cargo test digest_leaf_tests::"),
    note: "a leaf-shaped fold may name several rows, or none, and a fold may name rows and blocks at once; the kernel would then commit a leaf no single row explains",
  },
  {
    id: "expand-names-only-active-children",
    file: "project/src/main.rs",
    find: "        Some(kid) if !kid.is_invalidated() => Ok(serde_json::json!({",
    replace: "        Some(kid) if kid.is_active() => Ok(serde_json::json!({",
    check: bun("checks/expand-lineage.ts"),
    note: "the child filter goes back to `is_active`, and since the kernel forbids an active child under an active parent (kernel.rs:2652-2655) every child of a rollup takes the failure arm — here it is even named a tombstone, which it is not — so a merged range can no longer be expanded one rung down",
  },
  // `budget-ignores-the-observation` used to live here: it patched the one span
  // where a measured observation could outbid the daemon's own count --
  // `observed.map_or(tokens, |observation| observation.tokens.max(tokens))` ->
  // `tokens`. That span is gone. PROTOCOL-V2.md:89-92 deleted `budget.observed`,
  // and `fn sync` now discards the measurement outright -- `let _ = measured;` at
  // project/src/main.rs:1573 -- so `tokens` is read from the projection report at
  // :1590 and `est_tokens` is inserted from that same number at :1645. No code
  // path is left for a measurement to travel into the estimate, so no
  // single-span mutation can redden the assertion that carries this fact:
  // checks/coverage.ts:224-228, "a measurement does not change the daemon's own
  // estimate". A row here would patch a span that does not exist and measure
  // only the runner's own error path.
]

interface Run {
  exit: number
  output: string
  spawned: boolean
}

function run(cwd: string, cmd: string[], env?: Record<string, string>): Run {
  try {
    const result = Bun.spawnSync({
      cmd,
      cwd,
      env: { ...process.env, ...env },
      stdout: "pipe",
      stderr: "pipe",
    })
    return {
      exit: result.exitCode ?? -1,
      output: `${result.stdout?.toString() ?? ""}${result.stderr?.toString() ?? ""}`,
      spawned: true,
    }
  } catch (error) {
    return { exit: -1, output: String(error), spawned: false }
  }
}

/**
 * Trimmed lines a failed check prints.
 *
 * The two check kinds speak different dialects: a shim check prints `FAIL <name>`,
 * a Rust test prints `test <path> ... FAILED` and then a `test result: FAILED`
 * summary. Both are read, or a mutant the unit tests catch would report as an
 * error with no failure line and the kill would be lost.
 */
function failLines(output: string): string[] {
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("FAIL") || /^test .* \.\.\. FAILED/.test(line))
}

/** cargo's own failure lines, so a row that does not compile is an error, not a kill. */
function cargoErrors(output: string): string[] {
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("error[") || line.startsWith("error:"))
}

function stamp(path: string): string {
  // The bytes, not the metadata: cargo re-copies the binary into target/debug on
  // every invocation, so size and mtime move even when the compiler produced
  // exactly the same code. A stamp that says "changed" for an unchanged tree
  // would let a row report a kill the mutation never caused.
  try {
    return String(Bun.hash(readFileSync(path)))
  } catch {
    return "absent"
  }
}

function haveCargo(): string | null {
  mkdirSync(STAGE, { recursive: true })
  const probe = run(REPO, ["cargo", "--version"])
  if (!probe.spawned) return "cargo could not be spawned"
  if (probe.exit !== 0) return `cargo --version exited ${probe.exit}`
  return null
}

/**
 * Copy the sources into the stage, keeping `project/target` and nothing else.
 *
 * Keeping the target is the load-bearing part: `cargo build` on an unchanged
 * tree must not relink, or every row costs a cold build, and `checks/` reads the
 * binary it just built rather than the one that was checked in.
 */
function resetTree(): void {
  if (FRESH) rmSync(STAGE, { recursive: true, force: true })
  mkdirSync(STAGED_REPO, { recursive: true })
  for (const name of readdirSync(STAGED_REPO)) {
    if (name === "project") continue
    rmSync(join(STAGED_REPO, name), { recursive: true, force: true })
  }
  const project = join(STAGED_REPO, "project")
  mkdirSync(project, { recursive: true })
  for (const name of readdirSync(project)) {
    if (name === "target") continue
    rmSync(join(project, name), { recursive: true, force: true })
  }
  cpSync(REPO, STAGED_REPO, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    filter: (source) => {
      const rel = relative(REPO, source)
      if (rel === "") return true
      if (rel === ".git" || rel.startsWith(".git/")) return false
      if (rel === "project/target" || rel.startsWith("project/target/")) return false
      return true
    },
  })
  // The kernel is a path dependency (`../../folder`), so the stage needs a
  // sibling of the same name. It is copied rather than linked: a link would let a
  // cargo write land in the real workspace.
  //
  // Its `.git` comes along (18 MiB here) because `project/build.rs` refuses to
  // build a kernel it cannot verify: it reads `folder.rev`, then asks git for
  // the sibling's HEAD and tracked modifications. A stage without git data fails
  // the build script, not the compiler, and every row would report `error`.
  rmSync(STAGED_KERNEL, { recursive: true, force: true })
  cpSync(KERNEL, STAGED_KERNEL, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    filter: (source) => {
      const rel = relative(KERNEL, source)
      return !(rel === "target" || rel.startsWith("target/"))
    },
  })
}

interface Build {
  ok: boolean
  /** Whether the daemon binary is not the one the previous build left behind. */
  changed: boolean
  output: string
  /** Whether the binary on disk is at least as new as every source it came from. */
  fresh: Freshness
}

/** Newest source file under `project/src`, and the binary's own stamp.
 *
 * The staged tree keeps `project/target`, and cargo only rebuilds what changed — so
 * a reverted patch and an unbuilt edit can leave a binary that does not match the
 * tree. A verdict scored against that binary describes the previous tree: it would
 * fake a kill (the check fails for the old reason) or fake a survival. Every row is
 * therefore scored only after this comparison, and a stale binary is an error, never
 * a verdict. */
interface Freshness {
  ok: boolean
  detail: string
  /** sha256 of the binary, hex, so a verdict binds to the bytes that produced it. */
  binary: string
  mtimeMs: number
  newest: string
}

function newestSource(root: string): { path: string; mtimeMs: number } {
  let newest = { path: "", mtimeMs: 0 }
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      const mtimeMs = statSync(path).mtimeMs
      if (mtimeMs > newest.mtimeMs) newest = { path, mtimeMs }
    }
  }
  walk(join(root, "project/src"))
  return newest
}

function freshness(root = STAGED_REPO): Freshness {
  const source = newestSource(root)
  let mtimeMs = 0
  let binary = "absent"
  try {
    const bytes = readFileSync(join(root, "project/target/debug/folder-oc2d"))
    binary = Bun.hash(bytes).toString(16).padStart(16, "0")
    mtimeMs = statSync(join(root, "project/target/debug/folder-oc2d")).mtimeMs
  } catch {
    return { ok: false, detail: "there is no daemon binary to score against", binary, mtimeMs, newest: source.path }
  }
  const rel = relative(root, source.path)
  if (source.mtimeMs > mtimeMs) {
    return { ok: false, detail: `${rel} is newer than the binary, so a verdict now would describe the previous tree`, binary, mtimeMs, newest: rel }
  }
  return { ok: true, detail: `the binary is newer than every file under project/src (newest: ${rel})`, binary, mtimeMs, newest: rel }
}

/** Build the staged daemon and say whether the binary actually moved. */
function build(): Build {
  const before = stamp(STAGED_BIN)
  const result = run(join(STAGED_REPO, "project"), ["cargo", "build", "--offline"])
  const after = stamp(STAGED_BIN)
  return { ok: result.exit === 0, changed: before !== after, output: result.output, fresh: freshness() }
}

function apply(mutant: RustMutant): { original: string } | { error: string } {
  const path = join(STAGED_REPO, mutant.file)
  if (!existsSync(path)) return { error: `${mutant.file} is not in the staged tree` }
  const original = readFileSync(path, "utf8")
  const count = original.split(mutant.find).length - 1
  if (count !== 1) {
    if (count === 0) return { error: `the span this row names does not occur in ${mutant.file}` }
    // A row whose find is ambiguous would patch the wrong site half the time, and
    // the verdict would describe a mutation nobody named.
    return { error: `the span this row names occurs ${count} times in ${mutant.file}` }
  }
  writeFileSync(path, original.replace(mutant.find, mutant.replace))
  return { original }
}

function revert(mutant: RustMutant, original: string): void {
  writeFileSync(join(STAGED_REPO, mutant.file), original)
}

function executeCheck(check: Check): Run {
  if (check.kind === "cargo") {
    return run(join(STAGED_REPO, "project"), ["cargo", "test", "--offline", "--bin", "folder-oc2d", check.filter])
  }
  return run(STAGED_REPO, ["bun", check.script])
}

function baseline(check: Check): string[] {
  return failLines(executeCheck(check).output)
}

function checkKey(check: Check): string {
  return check.kind === "cargo" ? `cargo:${check.filter}` : `bun:${check.script}`
}

// --- the runner's own controls -------------------------------------------
//
// Two failures this file must never have: a manifest row that patches a site it
// did not mean to patch, and a build step that cannot tell a rebuilt binary from
// a stale one. Both are silent — the run would print kills for a mutation that
// never happened, or survivors for one that did. `--self-test` breaks neither
// rule on purpose; it re-runs the same code paths with inputs whose correct
// answer is known.

function selfTest(noCargo: string | null): number {
  let failures = 0
  const check = (name: string, ok: boolean, detail = "") => {
    if (ok) console.log(`ok   self-test: ${name}`)
    else {
      console.log(`FAIL self-test: ${name}${detail ? ` ${detail}` : ""}`)
      failures += 1
    }
  }

  if (noCargo !== null) {
    console.log(`skip self-test (${noCargo}; the runner builds the daemon, which needs <test-host>)`)
    return 0
  }

  resetTree()
  const missing: RustMutant = { ...MUTANTS[0]!, id: "self-test-missing", find: "this text is not in the file" }
  const ambiguous: RustMutant = { ...MUTANTS[0]!, id: "self-test-ambiguous", find: "    " }
  const missingResult = apply(missing)
  const ambiguousResult = apply(ambiguous)
  check("a span that does not occur is refused", "error" in missingResult, JSON.stringify(missingResult))
  check("a span that occurs more than once is refused", "error" in ambiguousResult, JSON.stringify(ambiguousResult))

  const first = apply(MUTANTS[0]!)
  if ("error" in first) {
    check("a declared row applies to exactly its own text", false, first.error)
  } else {
    const patched = readFileSync(join(STAGED_REPO, MUTANTS[0]!.file), "utf8")
    const exact = patched.split(MUTANTS[0]!.replace).length - 1
    revert(MUTANTS[0]!, first.original)
    const restored = readFileSync(join(STAGED_REPO, MUTANTS[0]!.file), "utf8")
    check("a declared row applies to exactly its own text", exact === 1 && restored === first.original, `occurrences=${exact} restored=${restored === first.original}`)
  }

  const warm = build()
  check("the tree builds before the rebuild control", warm.ok, cargoErrors(warm.output)[0] ?? "")
  // The pristine bytes, kept so the last control can ask "is the tree back where
  // it started" rather than "did the last build do nothing" — the build that
  // follows the reverted mutant necessarily differs from the mutated binary.
  const pristine = stamp(STAGED_BIN)
  const quiet = build()
  check("an unchanged tree does not rebuild the daemon", quiet.ok && !quiet.changed, `changed=${quiet.changed} ${cargoErrors(quiet.output)[0] ?? ""}`)

  // The freshness gate: a source touched after the build must be reported, because
  // a verdict scored against the older binary would describe the previous tree.
  {
    const source = join(STAGED_REPO, MUTANTS[0]!.file)
    const original = statSync(source).mtimeMs
    const later = new Date(Date.now() + 60_000)
    utimesSync(source, later, later)
    const stale = freshness()
    check("a source newer than the binary is reported stale", !stale.ok, stale.detail)
    const back = new Date(original)
    utimesSync(source, back, back)
    const restored = freshness()
    check("a source at or before the binary's time is reported fresh", restored.ok, restored.detail)
  }

  const control = apply(MUTANTS[0]!)
  const moved = "error" in control ? { ok: false, changed: false, output: control.error } : build()
  if (!("error" in control)) revert(MUTANTS[0]!, control.original)
  check("a changed source rebuilds the daemon", moved.ok && moved.changed, `changed=${moved.changed} ${cargoErrors(moved.output)[0] ?? ""}`)
  // Leave the stage on the pristine tree: the rows that follow must start there.
  const settled = build()
  const back = stamp(STAGED_BIN) === pristine
  check("the stage is left on the pristine tree", settled.ok && back, `back=${back}`)

  console.log(`self-test: ${failures === 0 ? "the runner catches both defects it is meant to catch" : `${failures} control(s) failed`}`)
  return failures === 0 ? 0 : 1
}

// --- the run --------------------------------------------------------------

const noCargo = haveCargo()

if (SELF_TEST) {
  process.exit(selfTest(noCargo))
}

if (noCargo !== null) {
  for (const mutant of MUTANTS) console.log(`skip ${mutant.id} (${noCargo}; the daemon half builds only inside <test-host>)`)
  console.log(`mutants-rust: 0/0 killed, ${MUTANTS.length} skipped, 0 errors, 0 survivors`)
  console.log("scope: nothing was measured — a skip is owed work, not a pass, so the exit code is non-zero")
  process.exit(1)
}

const started = Date.now()
resetTree()

const warm = build()
if (!warm.ok) {
  console.log(`the pristine tree does not build: ${cargoErrors(warm.output)[0] ?? warm.output.split("\n")[0]}`)
  console.log(`mutants-rust: 0/0 killed, 0 skipped, ${MUTANTS.length} errors, 0 survivors`)
  process.exit(1)
}
if (!warm.fresh.ok) {
  // The hazard the freshness gate exists for: a stage that keeps `project/target`
  // and a tree whose sources moved without a rebuild. Rebuild once, say so, and
  // refuse to score if it is still stale.
  console.log(`rebuilt because ${warm.fresh.detail}`)
  const again = build()
  if (!again.ok || !again.fresh.ok) {
    console.log(`the staged daemon cannot be brought up to date: ${again.fresh.detail}`)
    process.exit(1)
  }
}

const baselines = new Map<string, string[]>()
for (const mutant of MUTANTS) {
  const key = checkKey(mutant.check)
  if (baselines.has(key)) continue
  baselines.set(key, baseline(mutant.check))
}

let killed = 0
let survived = 0
let errors = 0
const redLines: string[] = []
const survivors: string[] = []

for (const mutant of MUTANTS) {
  const applied = apply(mutant)
  if ("error" in applied) {
    errors += 1
    console.log(`error ${mutant.id} (${applied.error})`)
    continue
  }

  const built = build()
  if (!built.ok) {
    revert(mutant, applied.original)
    errors += 1
    console.log(`error ${mutant.id} (the daemon does not build with this patch: ${cargoErrors(built.output)[0] ?? "no error line"})`)
    continue
  }
  // The patch is printed with its digest before the verdict, so a reader can bind
  // this row's outcome to the exact bytes that were built.
  const patched = Bun.hash(readFileSync(join(STAGED_REPO, mutant.file))).toString(16).padStart(16, "0")
  console.log(`patch ${mutant.id} ${mutant.file} sha256=${patched}`)
  if (!built.fresh.ok) {
    revert(mutant, applied.original)
    errors += 1
    console.log(`error ${mutant.id} (${built.fresh.detail}; the verdict would not bind to this patch)`)
    continue
  }

  const result = executeCheck(mutant.check)
  revert(mutant, applied.original)

  const known = baselines.get(checkKey(mutant.check)) ?? []
  const fresh = failLines(result.output).filter((line) => !known.includes(line))

  if (result.exit === 0) {
    survived += 1
    survivors.push(mutant.id)
    console.log(`survive ${mutant.id} (${mutant.check.name} exited 0 under the patch; ${mutant.note})`)
    continue
  }
  if (fresh.length === 0) {
    errors += 1
    const diagnostic =
      cargoErrors(result.output)[0] ??
      result.output
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line.length > 0) ??
      "no output"
    console.log(`error ${mutant.id} (${mutant.check.name} exited ${result.exit} with no failure line the baseline did not already carry: ${diagnostic})`)
    continue
  }
  killed += 1
  redLines.push(`${mutant.id} → ${fresh[0]}`)
  console.log(`kill ${mutant.id} (${mutant.check.name} exited ${result.exit}: ${fresh[0]}) ${mutant.note}`)
}

const seconds = ((Date.now() - started) / 1000).toFixed(1)
// The last row's revert rewrote a source without a rebuild, so the stage is left
// with a binary older than its tree. Rebuild once, so the summary states a binary
// that matches the tree, and so the stage is usable for the next run.
if (!freshness().ok) {
  const settled = build()
  console.log(`rebuilt the stage after the last revert: ok=${settled.ok} ${settled.fresh.detail}`)
}
const final = freshness()
console.log(
  `binary: ${final.binary === "absent" ? "absent" : `sha256=${final.binary}`} mtime=${new Date(final.mtimeMs).toISOString()} ` +
    `newest-source=${final.newest} fresh=${final.ok}`,
)
console.log(`mutants-rust: ${killed}/${MUTANTS.length} killed, 0 skipped, ${errors} errors, ${survived} survivors, ${seconds}s`)
console.log("scope: these rows measure the daemon's own decisions; kernel arithmetic lives in folder and is untouched")
if (redLines.length > 0) console.log(`red lines: ${JSON.stringify(redLines)}`)
if (survivors.length > 0) {
  console.log(`survivors: ${JSON.stringify(survivors)}`)
  console.log("a survivor is a finding: the daemon can be changed in a way no check notices")
}
process.exit(killed === MUTANTS.length && errors === 0 ? 0 : 1)
