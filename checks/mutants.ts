/**
 * G7 mutation refresh: one re-runnable table of mutants over the shim.
 *
 * Every check in this tree carries its own hand-made proof in a report. Those
 * proofs are real, but they are scattered and none of them re-runs. This is the
 * single artefact that does: each row names a mutation of production code and the
 * check that must go red because of it, and the harness proves the red line rather
 * than trusting a prior report.
 *
 * Rules the harness keeps, so a green run means something:
 *
 *  - `find` must occur exactly once in `file`. Zero occurrences means the code
 *    moved on and the row no longer describes this tree; two means the row is
 *    ambiguous. Either way that is a broken row, reported as `error`, never as a
 *    kill — a mutant that never landed cannot have been caught.
 *  - The live tree is never patched. One subtractive copy is staged under the
 *    system temp dir (`cp -a` semantics minus `project/target`, `.git`,
 *    `node_modules`, since the working tree is dirty mid-campaign and
 *    `git archive HEAD` would test a different tree than the one under review),
 *    rows are applied and reverted inside the copy, and the copy is removed.
 *  - A check that exits non-zero carrying no failure line the baseline did not
 *    already carry did not run: it is `error`, not a kill.
 *  - `kind: "rust"` rows are declared and skipped. A cargo build per mutant costs
 *    more than this gate is worth today, so the kill rate below is a shim kill
 *    rate and nothing else; it says nothing about the daemon.
 *  - Bare-safe: no arguments, one process, well under the 120 s the verify sweep
 *    allows (`verify.sh` runs every `checks/*.ts` with no arguments).
 *
 * `bun checks/mutants.ts --self-test` additionally runs a deliberate no-op mutant
 * (find === replace) and expects it to `survive`, which must make the run exit 1.
 * The bare run never executes it: a self-test that red-lights every bare run is a
 * gate nobody can leave switched on.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const REPO = new URL("../", import.meta.url).pathname
const SELF_TEST = process.argv.includes("--self-test")

interface Mutant {
  readonly id: string
  readonly file: string
  readonly find: string
  readonly replace: string
  readonly check: string
  readonly kind: "bun" | "rust" | "dead"
  readonly expect: "kill"
  /** Why this row exists, and what its survival would mean. */
  readonly note: string
}

/**
 * The shim's load-bearing guards. Each row is a real defect that was found in
 * review or in a live probe during this campaign; none of them is trivia.
 */
const MUTANTS: ReadonlyArray<Mutant> = [
  {
    id: "settings-version-after-only",
    file: "plugin/settings.ts",
    kind: "bun",
    check: "checks/settings.ts",
    expect: "kill",
    note: "an unsupported version must be refused before its fields are interpreted",
    find: `  const version = field(root, "version", "settings")
  if (version !== SETTINGS_VERSION) {
    throw new Error(
      \`version \${JSON.stringify(version)} is not supported; this build reads version \${SETTINGS_VERSION}\`,
    )
  }
  only(root, TOP_KEYS, "settings")`,
    replace: `  only(root, TOP_KEYS, "settings")
  const version = field(root, "version", "settings")`,
  },
  {
    id: "settings-no-machine-ceiling",
    file: "plugin/settings.ts",
    kind: "bun",
    check: "checks/settings.ts",
    expect: "kill",
    note: "1e20 is finite and integral in JavaScript but not a u64; without the ceiling the loader admits what the daemon refuses",
    find: `  if ((raw as number) > Number.MAX_SAFE_INTEGER) {
    fail(\`\${at}.\${name}\`, \`does not fit this machine: \${raw}\`)
  }`,
    replace: `  // mutant: no machine-fit ceiling`,
  },
  {
    id: "admission-serialise-fail-open",
    file: "plugin/admission.ts",
    kind: "bun",
    check: "checks/admission.ts",
    expect: "kill",
    note: "the F-T fail-open: an unserialisable array must be refused, never measured as zero tokens",
    find: `  } catch (error) {
    throw new Unmeasurable(\`the message list cannot be serialised: \${error instanceof Error ? error.message : String(error)}\`)
  }`,
    replace: `  } catch {
    text = ""
  }`,
  },
  {
    id: "admission-no-cycle-guard",
    file: "plugin/admission.ts",
    kind: "bun",
    check: "checks/admission.ts",
    expect: "kill",
    note: "the walk's own stack is what names a cycle; without it the serialiser overflows and the request is measured as a crash instead of refused by name (the two guards are the same predicate over arrays and objects, so only neutralising the stack itself is a single point)",
    find: `  const seen = new WeakSet<object>()`,
    replace: `  const seen = { has: () => false, add: () => undefined, delete: () => false } as unknown as WeakSet<object>`,
  },
  {
    id: "admission-ratio-above-one",
    file: "plugin/admission.ts",
    kind: "bun",
    check: "checks/admission.ts",
    expect: "kill",
    note: "an unclamped ratio lets the estimate exceed the byte bound it is supposed to sit under",
    find: `  return Math.min(1, ratio)`,
    replace: `  return ratio`,
  },
  {
    id: "admission-media-free",
    file: "plugin/admission.ts",
    kind: "bun",
    check: "checks/admission.ts",
    expect: "kill",
    note: "C6.6: an image is charged its flat cost; printing it as zero tokens admits a 3 MB request as free",
    find: `      tokens: tally.images * MEDIA_TOKEN_COST.image + tally.documents * MEDIA_TOKEN_COST.document,`,
    replace: `      tokens: 0,`,
  },
  {
    id: "index-empty-row-ungated",
    file: "plugin/index.ts",
    kind: "dead",
    check: "checks/convergence.ts",
    expect: "kill",
    note: "F-Z: an empty history still has to fit the window and keep its output floor; the ungated early return dispatches anything — unreachable today: rowsOf (plugin/index.ts:1048-1054) maps every message to a row, so rows.length === 0 exactly when messages.length === 0, and validateStructure(messages) at plugin/index.ts:1626-1631 refuses an empty array as host_invalid under the empty_messages rule before the empty-rows branch at plugin/index.ts:1862-1863 can run. Declared dead, not counted as a kill; the refusal that makes it unreachable is asserted by checks/hook.ts:484 (F5), checks/hook.ts:856 and checks/convergence.ts:752-753 (S11).",
    find: `    const verdict = decideSize(budget, hostCount, settings.size_gate)
    if (!verdict.ok) {
      const refusal = new Refusal(
        "over_budget",
        \`the session has no rows to fold and the host's own request is \${verdict.evidence.deciding} tokens \` +`,
    replace: `    return
    const verdict = decideSize(budget, hostCount, settings.size_gate)
    if (!verdict.ok) {
      const refusal = new Refusal(
        "over_budget",
        \`the session has no rows to fold and the host's own request is \${verdict.evidence.deciding} tokens \` +`,
  },
  {
    id: "index-no-measured-handback",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/accounting.ts",
    expect: "kill",
    note: "R2: the previous turn's measured triple is what the daemon calibrates against; dropping it silently re-estimates every turn",
    find: `    if (serveFresh && served !== undefined) {
      request.measured = { chars: served.chars, tokens: served.tokens, messages: served.messages }
    }`,
    replace: `    if (serveFresh && served === undefined) {
      request.measured = { chars: served.chars, tokens: served.tokens, messages: served.messages }
    }`,
  },
  {
    id: "events-keep-truncated-tail",
    file: "plugin/events.ts",
    kind: "bun",
    check: "checks/plugin-events.ts",
    expect: "kill",
    note: "recovery reads the last complete line; a writer that starts from the first event rewinds seq and duplicates numbers after a restart",
    find: `  for (let index = lines.length - 1; index >= 0; index -= 1) {`,
    replace: `  for (let index = 0; index >= 0; index -= 1) {`,
  },
  {
    id: "events-append-throws",
    file: "plugin/events.ts",
    kind: "bun",
    check: "checks/plugin-events.ts",
    expect: "kill",
    note: "the log is best effort: a write failure is counted, never allowed to end the turn",
    find: `    } catch (error) {
      // The counter is the visible signal and stderr the one-time notice. For
      // most records that is enough; a caller that must persist first reads the
      // \`false\` this returns and acts on it itself.
      this.failed += 1`,
    replace: `    } catch (error) {
      throw error`,
  },
  {
    id: "admission-projection-keeps-repair",
    file: "plugin/admission.ts",
    kind: "bun",
    check: "checks/admission.ts",
    expect: "kill",
    note: "the host repairs an unpaired call, a projection must not: dropping a result while keeping its call is projection_invalid — the origin is what carries that, so a repair the projection introduced has to count (the brief names plugin/projection.ts; the rule lives in admission.ts:506/635)",
    find: `  const introducedRepairs = final.repairs.filter((repair) => !seenRepairs.has(repairKey(repair)))`,
    replace: `  const introducedRepairs: Repair[] = []`,
  },
  {
    id: "oracle-not-covered-passes",
    file: "checks/oracle.ts",
    kind: "dead",
    check: "checks/oracle.ts",
    expect: "kill",
    note: "F-P: an absent wire comparison is not a pass unless the document names the absence — unreachable today: every document under checks/fixtures/requests defines expectWire, and checkDocument (oracle.ts:753-796) is never called by the CLI, so the guard protects a path the corpus cannot enter. Declared, not counted as a kill, until a document without a wire exists.",
    find: `  const wireMatch = wire === undefined ? verdict.wire !== "not-covered" : wire === verdict.wire
  if (wire !== undefined) {`,
    replace: `  const wireMatch = wire === undefined ? true : wire === verdict.wire
  if (wire !== undefined) {`,
  },
  {
    id: "index-envelope-passthrough",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/envelope.ts",
    expect: "kill",
    note: "C4: the summary reaches the model inside the envelope; a passthrough ships model text as if the operator wrote it",
    find: `    out.push({ ...entry, text: checkpointEnvelope(checkpointHandle(entry.block), text, line, shared) })`,
    replace: `    out.push(entry)`,
  },
  {
    id: "index-account-line-dropped",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/accounting.ts",
    expect: "kill",
    note: "Item 3: the commit turn's model-visible array omits the volatile per-turn account line for cache-prefix determinism; injecting an account line here breaks the byte-for-byte deterministic envelope check in checks/accounting.ts",
    find: `      return enveloped(projection, undefined, settings.shared_guidance === 1)`,
    replace: `      return enveloped(projection, "This projection replaced 1 row: estimated 0 → 0 tokens.", settings.shared_guidance === 1)`,
  },
  {
    id: "index-repeat-span-allowed",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/convergence.ts",
    expect: "kill",
    note: "C5 (a): a span the summariser already failed on must not be bought again",
    find: `      if (!mayTake(spanKey, foldSections(reply.fold))) {`,
    replace: `      if (false) {`,
  },
  {
    id: "index-identity-counts-not-content",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/hook.ts",
    expect: "kill",
    note: "D1: the measured triple is sent, so its identity must describe the array it is sent with; a length without a content hash lets a row edited under the same id be handed the previous turn's triple",
    find: `  return \`\${messages.length}\\u0000\${body.length}\\u0000\${Bun.hash(body).toString(16)}\``,
    replace: `  return \`\${messages.length}\\u0000\${body.length}\``,
  },
  {
    id: "index-dispatch-always-projection",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/hook.ts",
    expect: "kill",
    note: "D4: the admission event is also written on turns where no projection was applied and the host's own array went out; calling that a projection reports a move the turn did not make",
    find: `        const dispatched = final === (messages as unknown) ? "host" : "projection"`,
    replace: `        const dispatched = "projection"`,
  },
  {
    id: "index-fold-malformed-invents-span-key",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/hook.ts",
    expect: "kill",
    note: "R50: a fold that names no sources is malformed and refused by name; the old span fallback gave it an invented identity, which also let two source-less folds over one span share a key",
    find: `  if (sources.length === 0) {`,
    replace: `  if (sources.length === 0 && span === null) {`,
  },
  {
    id: "index-regate-ignores-projection-structure",
    file: "plugin/index.ts",
    kind: "bun",
    check: "checks/hook.ts",
    expect: "kill",
    note: "the commit reply's projection is re-gated before dispatch; without the structural test a projection that keeps a tool-call while dropping its result is dispatched, and the host has to repair the request with \"Tool result missing\" — `attribution` reports that introduced repair as origin \"projection\" (plugin/admission.ts:585-600) and checks/hook.ts case D3(iv) holds the refusal",
    find: `                settled === (messages as unknown) ||
                settledOrigin.origin === "projection" ||`,
    replace: `                settled === (messages as unknown) ||`,
  },
  {
    id: "rust-rows-select-narrows-nothing",
    file: "project/src/rows.rs",
    kind: "rust",
    check: "checks/rows.ts",
    expect: "kill",
    note: "declared for the daemon's half of G7; skipped because a cargo build per mutant costs more than this gate is worth",
    find: `fn select`,
    replace: `fn select`,
  },
  {
    id: "rust-settings-version-ceiling",
    file: "project/src/config.rs",
    kind: "rust",
    check: "checks/events.ts",
    expect: "kill",
    note: "declared for the daemon's half of G7; skipped for the same reason: it needs a build at the pinned revision",
    find: `pub const VERSION: u64 = 2;`,
    replace: `pub const VERSION: u64 = 2;`,
  },
]

/** The one row the bare run must never execute: surviving is its expected result. */
const SELF_TEST_MUTANT: Mutant = {
  id: "noop-self-test",
  file: "plugin/settings.ts",
  kind: "bun",
  check: "checks/settings.ts",
  expect: "kill",
  note: "find === replace, so the staged tree is unchanged and the check must still pass; this proves the harness reports survivors instead of crediting every row a kill",
  find: `export function parseSettings(value: unknown): Settings {`,
  replace: `export function parseSettings(value: unknown): Settings {`,
}

const EXCLUDED = ["project/target", ".git", "node_modules"]
/** The one thing under `project/target` a check really reads: the daemon binary. */
const KEPT = ["project/target/debug/folder-oc2d"]

/**
 * The tally every check prints last: `FAIL (2)` (checks/accounting.ts:725) and the
 * `FAIL (12 of 34)` variant (checks/obligations.ts:365, checks/journal.ts:838). It
 * is a count, not a failure: counted as one it inflates every baseline by a line
 * and names nothing, so a kill could be measured against a number instead of a red.
 */
const SUMMARY_LINE = /^FAIL \(\d+( of \d+)?\)$/

/** Fail lines only: the checks print one `FAIL <name> <detail>` line per failure. */
function failLines(output: string): string[] {
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("FAIL") && !SUMMARY_LINE.test(line))
}

interface Run {
  readonly exit: number
  readonly output: string
  readonly spawned: boolean
}

function run(cwd: string, script: string): Run {
  try {
    const proc = Bun.spawnSync({ cmd: ["bun", script], cwd, stdout: "pipe", stderr: "pipe" })
    return {
      exit: proc.exitCode ?? 1,
      output: `${proc.stdout?.toString() ?? ""}\n${proc.stderr?.toString() ?? ""}`,
      spawned: true,
    }
  } catch {
    return { exit: 1, output: "", spawned: false }
  }
}

function stageTree(): string {
  const root = mkdtempSync(join(tmpdir(), "acp-mutants-"))
  const stage = join(root, "stage")
  cpSync(REPO, stage, {
    recursive: true,
    // Timestamps are part of what the checks read: a staged binary must stay older
    // than the sources it was built from, or the stale-daemon guard turns into a
    // false parity run (and 38 s of probe timeouts).
    preserveTimestamps: true,
    // Subtractive copy: the campaign tree is dirty, so `git archive HEAD` would
    // test a different tree than the one under review; the build directory and
    // the history carry nothing a check reads.
    filter: (source: string) => {
      const rel = source.slice(REPO.length).replace(/^\/+/, "")
      if (KEPT.some((keep) => keep === rel || keep.startsWith(`${rel}/`))) return true
      return !EXCLUDED.some((skip) => rel === skip || rel.startsWith(`${skip}/`))
    },
  })
  return root
}

/**
 * A baseline is the control run: the check in the unmutated staged tree. A red
 * control is not a usable baseline — in an unbuilt stage it is the missing daemon
 * binary — so every "did the mutant make it go red" answer below would be
 * measured against a check that was already red for a reason the mutant did not
 * cause. That is a harness defect, not a kill: refuse the whole run by name and
 * keep the tally from being printed at all.
 */
function refuseBaseline(check: string, result: Run, known: string[]): never {
  const state = result.spawned ? `exit ${result.exit}` : `could not be started (exit ${result.exit})`
  const lines = known.length > 0 ? known.map((line) => `  ${line}`).join("\n") : "  (no FAIL line printed)"
  process.stderr.write(
    `mutants: harness refusal — the baseline for ${check} is red in the unmutated staged tree (${state}).\n` +
      `A kill requires the check to pass before the mutation, so no mutant is measured against this baseline.\n` +
      `baseline FAIL lines:\n${lines}\n`,
  )
  rmSync(root, { recursive: true, force: true })
  process.exit(2)
}

const root = stageTree()
const stage = join(root, "stage")
let killed = 0
let runCount = 0
let skipped = 0
let errors = 0
let survivors = 0
const redLines: string[] = []

/** Baseline per check: what was already red before any mutant touched the tree. */
const baseline = new Map<string, string[]>()
for (const mutant of MUTANTS) {
  if (mutant.kind !== "bun" || baseline.has(mutant.check)) continue
  const result = run(stage, mutant.check)
  const known = failLines(result.output)
  if (result.exit !== 0 || !result.spawned) refuseBaseline(mutant.check, result, known)
  baseline.set(mutant.check, known)
  console.log(`baseline ${mutant.check} exit ${result.exit}${known.length > 0 ? ` (${known.length} failures already)` : ""}`)
}

function apply(mutant: Mutant): string | null {
  const path = join(stage, mutant.file)
  let original: string
  try {
    original = readFileSync(path, "utf8")
  } catch (error) {
    return `cannot read ${mutant.file}: ${error instanceof Error ? error.message : String(error)}`
  }
  const occurrences = original.split(mutant.find).length - 1
  if (occurrences !== 1) {
    return `\`find\` occurs ${occurrences} times in ${mutant.file}; a drifted row is a broken row, not a survivor`
  }
  writeFileSync(path, original.replace(mutant.find, mutant.replace))
  return null
}

function revert(mutant: Mutant, original: string): void {
  writeFileSync(join(stage, mutant.file), original)
}

function execute(mutant: Mutant, report: boolean): void {
  if (mutant.kind === "rust") {
    skipped += 1
    if (report) console.log(`skip ${mutant.id} (rust: needs a cargo build at the pinned revision; counted separately)`)
    return
  }
  if (mutant.kind === "dead") {
    skipped += 1
    if (report) console.log(`skip ${mutant.id} (unreachable: ${mutant.note})`)
    return
  }
  const path = join(stage, mutant.file)
  const original = readFileSync(path, "utf8")
  const problem = apply(mutant)
  if (problem !== null) {
    errors += 1
    console.log(`error ${mutant.id} (${problem})`)
    return
  }
  let result: Run
  const startedAt = Date.now()
  try {
    result = run(stage, mutant.check)
  } finally {
    revert(mutant, original)
  }
  const ms = Date.now() - startedAt
  runCount += 1
  if (!result.spawned) {
    errors += 1
    console.log(`error ${mutant.id} (${mutant.check} could not be started in the staged tree)`)
    return
  }
  const known = baseline.get(mutant.check) ?? []
  const fresh = failLines(result.output).filter((line) => !known.includes(line))
  if (result.exit === 0) {
    survivors += 1
    console.log(`survive ${mutant.id} (${mutant.check} exited 0; ${mutant.note}) ${ms}ms`)
    return
  }
  if (fresh.length === 0) {
    errors += 1
    console.log(`error ${mutant.id} (${mutant.check} exited ${result.exit} with no failure line the baseline did not already carry) ${ms}ms`)
    return
  }
  killed += 1
  redLines.push(`${mutant.id} → ${fresh[0]}`)
  console.log(`kill ${mutant.id} (${mutant.check} exited ${result.exit}: ${fresh[0]}) ${ms}ms`)
}

const started = Date.now()
for (const mutant of MUTANTS) execute(mutant, true)
if (SELF_TEST) execute(SELF_TEST_MUTANT, true)

rmSync(root, { recursive: true, force: true })

const seconds = ((Date.now() - started) / 1000).toFixed(1)
console.log(
  `mutants: ${killed}/${runCount} killed, ${skipped} skipped, ${errors} errors` +
    `${SELF_TEST ? ", self-test included" : " (bare run: the no-op self-test is behind --self-test)"}` +
    `, ${seconds}s`,
)
console.log("scope: every count above is a shim kill rate; kind:rust rows are declared and skipped, so this says nothing about the daemon.")
if (redLines.length > 0) console.log(`red lines: ${JSON.stringify(redLines)}`)
process.exit(survivors > 0 || errors > 0 ? 1 : 0)
