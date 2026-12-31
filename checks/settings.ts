// Settings checks for `folder-oc2d` and the shim.
//
// Run: bun checks/settings.ts
//
// Two separate promises are checked here.
//
//   - The path travels. `--settings` names a file the daemon reads once, before it
//     accepts a request, and the daemon has no compiled policy to fall back on, so
//     every spawn must name one. The shim resolves the path it was given (or the
//     shipped file) to an absolute real path, fails visibly when that path cannot
//     be used, and always passes the resolved path on. Dropping it in the shim — or
//     accepting a start without it in the daemon — would run a policy nobody chose,
//     and nothing would ever say so.
//   - Both loaders read the same policy. The plugin parses the file for the budget
//     arithmetic and the shim's timeouts; the daemon parses it for the folding. A
//     file one of them accepts and the other refuses is a policy that exists in one
//     process and not the other, so every invalid fixture must be rejected by both
//     and the shipped file must be accepted by both.

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})

import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseSettings, readSettings } from "../plugin/settings"
import { DAEMON, gateDaemonBinary } from "./daemon-args.ts"

const { Backend, handleContext, resolveSettingsFile } = await import("../plugin/index.ts")

const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`
const dir = mkdtempSync(join(tmpdir(), "acp-settings-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}
/** The only checks allowed to report PEND, by name.
 *
 * Empty on purpose: everything this file can measure, it measures. A name not on
 * this list that pends is a FAIL, because a line that never runs must not be able
 * to look green while the file exits 0 — that is the shape `checks/admission.ts`
 * uses for the same reason. */
const PENDING_ALLOWED = new Set<string>([])
function pending(name: string, why: string) {
  if (PENDING_ALLOWED.has(name)) {
    console.log(`PEND ${name} ${why}`)
    return
  }
  console.log(`FAIL ${name} (pended but is not an allowed pending check: ${why})`)
  failures++
}

/** The daemon's verdict on an argv it should refuse: exit code and stderr. */
async function refusal(argv: string[]): Promise<{ code: number; stderr: string }> {
  // The argv is the thing under test (deliberately malformed), so it cannot
  // come from `daemonArgv`; the binary still comes through the gate.
  const proc = Bun.spawn([gateDaemonBinary().path, ...argv], { stdin: "ignore", stdout: "ignore", stderr: "pipe" })
  const stderr = await new Response(proc.stderr as ReadableStream<Uint8Array>).text()
  const code = await Promise.race([proc.exited, Bun.sleep(5_000).then(() => -1)])
  if (code === -1) proc.kill()
  return { code, stderr }
}

/** Start the daemon and report whether it stopped on its own within two seconds. */
async function probe(argv: string[]): Promise<number | null> {
  const proc = Bun.spawn([gateDaemonBinary().path, ...argv], { stdin: "pipe", stdout: "ignore", stderr: "ignore" })
  const code = await Promise.race([proc.exited, Bun.sleep(2_000).then(() => null)])
  if (code === null) proc.kill()
  return code
}

/** Run the daemon's diagnostic print and read the policy it answers with. */
async function printPolicy(path: string): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn([gateDaemonBinary().path, "--settings", path, "--print-settings"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout as ReadableStream<Uint8Array>).text(),
    new Response(proc.stderr as ReadableStream<Uint8Array>).text(),
  ])
  const code = await proc.exited
  return { code, stdout, stderr }
}

// The daemon holds shares as exact rationals, so its printout states a pair rather
// than the decimal the file wrote. This converts the file's literal the same way
// and in the same terms — integer arithmetic, never a float — so the comparison
// below is "did both sides read 0.45 as 9/20", not "do two f64s look alike".
function rational(value: number | null): { numerator: number; denominator: number } | null {
  if (value === null) return null
  // JSON states a small ratio as `1e-7` as readily as `0.0000001`, and `String()`
  // renders the shortest text that round-trips, so that is the literal to read —
  // splitting on "." turned `1e-7` into BigInt("1e-7") and threw, while the daemon
  // answered 1/10000000 for the same file.
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(value))
  if (match === null) throw new Error(`not a decimal literal: ${String(value)}`)
  const [, sign, whole, fraction = "", exponent = "0"] = match
  const digits = BigInt(`${whole}${fraction}`) * (sign === "-" ? -1n : 1n)
  const scale = Number(exponent) - fraction.length
  const numerator = scale >= 0 ? digits * 10n ** BigInt(scale) : digits
  const denominator = scale >= 0 ? 1n : 10n ** BigInt(-scale)
  const reduce = (a: bigint, b: bigint): bigint => (b === 0n ? a : reduce(b, a % b))
  const divisor = reduce(numerator, denominator)
  return { numerator: Number(numerator / divisor), denominator: Number(denominator / divisor) }
}

/** Every path at which the daemon's printout and the document disagree. */
function differences(shown: any, wanted: any, at = ""): string[] {
  const address = at || "."
  if (wanted === null || shown === null || typeof wanted !== "object" || typeof shown !== "object") {
    return JSON.stringify(shown) === JSON.stringify(wanted)
      ? []
      : [`${address} is ${JSON.stringify(shown)}, not ${JSON.stringify(wanted)}`]
  }
  const names = new Set([...Object.keys(wanted), ...Object.keys(shown)])
  return [...names].flatMap((name) => {
    if (!(name in wanted)) return [`${at ? `${at}.` : ""}${name} is stated only by the daemon`]
    if (!(name in shown)) return [`${at ? `${at}.` : ""}${name} is missing from the daemon`]
    return differences(shown[name], wanted[name], at ? `${at}.${name}` : name)
  })
}

/** The numbers the daemon may add of its own onto the document's limits. */
const LIMIT_KEYS = [
  "protected_recent_tokens",
  "protected_min_rows",
  "summary_prompt_chars",
  "summary_row_chars",
  "span_target_tokens",
  "wide_merge_width",
  "summary_max_tokens",
  "summary_input_share",
  "summariser_input_tokens",
  "digest_max_tokens",
  "digest_text_chars",
  "digest_reasoning_chars",
  "digest_tool_input_chars",
  "digest_tool_head_chars",
  "digest_tool_tail_chars",
  "max_folds_per_turn",
  "turn_work_budget_ms",
  "summariser_timeout_ms",
  "daemon_request_timeout_ms",
  "output_reserve_floor",
  "output_floor_tokens",
  "admission_margin",
  "estimator_prior_tokens_per_char",
  "estimator_safety_factor",
  "overflow_step",
  "max_consecutive_overflows",
  "shared_guidance",
  "size_gate",
  "expand_max_tokens",
  "auto_compression",
  "detached_folds",
  "fold_range_tokens",
  "fold_keep_tail_tokens",
  "fold_tail_down",
  "fold_target_tokens",
  "fold_output_floor_tokens",
  "settle_wait",
  "settle_wait_step_tokens",
  "tier_mass_share",
] as const
const LIMIT_SHARES = new Set([
  "summary_input_share",
  "estimator_prior_tokens_per_char",
  "estimator_safety_factor",
  "overflow_step",
  "tier_mass_share",
])

/** The policy the daemon must print for a version 3 document, in the daemon's shape. */
function expectedPolicy(file: any) {
  const limits: Record<string, unknown> = {}
  for (const name of LIMIT_KEYS) {
    limits[name] = LIMIT_SHARES.has(name) ? rational(file[name]) : file[name]
  }
  return {
    version: 3,
    leaf_bound_divisor: file.leaf_bound_divisor,
    rollup_bound_divisor: file.rollup_bound_divisor,
    frontier_cap: file.frontier_cap,
    nudge_growth_tokens: file.nudge_growth_tokens,
    min_growth_floor: file.min_growth_floor,
    min_growth_ratio: rational(file.min_growth_ratio),
    tier_nudge_tokens: file.tier_nudge_tokens,
    max_context_pressure: rational(file.max_context_pressure),
    min_pressure_benefit_tokens: file.min_pressure_benefit_tokens,
    min_pressure_benefit_ratio: rational(file.min_pressure_benefit_ratio),
    selection: file.selection,
    limits,
    models: Object.fromEntries(
      Object.entries(file.models).map(([name, policy]: [string, any]) => [
        name,
        { kind: policy.kind, framing_bytes: policy.framing_bytes, derivation: policy.derivation },
      ]),
    ),
  }
}

// A binary older than the sources it was built from is not evidence about the
// sources. The daemon assertions below are named as pending instead of passing
// vacuously against a build that predates the settings work.
const daemonBuiltAt = existsSync(DAEMON) ? statSync(DAEMON).mtimeMs : 0
const daemonSourceAt = ["main.rs", "config.rs", "rows.rs"]
  .map((name) => `${import.meta.dir}/../project/src/${name}`)
  .filter((path) => existsSync(path))
  .reduce((newest, path) => Math.max(newest, statSync(path).mtimeMs), 0)
const daemonCurrent = daemonBuiltAt > 0 && daemonBuiltAt >= daemonSourceAt

/** A backend that records the argv it was spawned with and answers one request. */
function stub(tag: string): { bin: string; argv: () => string[] } {
  const record = join(dir, `argv-${tag}.txt`)
  const bin = join(dir, `stub-${tag}.sh`)
  // The record path is derived from the stub's own directory: the daemon is
  // spawned by the shim, so an environment variable set here would have to
  // survive that spawn, and a check that depends on it would be testing the
  // environment rather than the argv.
  writeFileSync(
    bin,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "$(dirname "$0")/argv-${tag}.txt"\nread line\nprintf '{"version":2,"ok":true,"verb":"status"}\\n'\n`,
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    argv: () => {
      const argv = readFileSync(record, "utf8").split("\n")
      argv.pop() // the newline-terminated file leaves one empty tail element
      return argv
    },
  }
}

// ------------------------------------------------------------ the path travels

// 1. An empty path is refused, and the message names what is wrong.
if (!daemonCurrent) {
  pending("settings:daemon-empty-path", "the built daemon predates the sources, so its startup is not evidence")
} else {
  const { code, stderr } = await refusal([dir, "--settings", ""])
  check("an empty --settings path stops the daemon", code === 2, `code ${code}`)
  check(
    "the refusal names the empty settingsFile path",
    stderr.includes("refusing to start") && stderr.includes("settingsFile path is empty"),
    JSON.stringify(stderr.trim()),
  )
}

// 2. `--settings` without a value is still refused as before.
if (!daemonCurrent) {
  pending("settings:daemon-missing-value", "the built daemon predates the sources, so its startup is not evidence")
} else {
  const { code, stderr } = await refusal([dir, "--settings"])
  check("a missing --settings value stops the daemon", code === 2, `code ${code}`)
  check("the refusal asks for a file path", stderr.includes("--settings needs a file path"), JSON.stringify(stderr.trim()))
}

// 3. An unusable path is refused by the shim, by name, instead of being dropped.
//
// The old contract let the shim pass `undefined` through and start the daemon on
// its compiled constants; O1 closes that hole, so what is measured here is the
// refusal itself. Both halves matter: a path that does not exist and a path that
// exists but is not a file must each stop the shim before a child is spawned, and
// the message must name the path it was told to read.
{
  const missing = join(dir, "no-such-settings.json")
  let detail = ""
  try {
    resolveSettingsFile(missing)
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error)
  }
  check(
    "a settings file that does not exist stops the shim",
    detail.includes("cannot be found") && detail.includes(missing),
    JSON.stringify(detail),
  )

  let directoryDetail = ""
  try {
    resolveSettingsFile(dir)
  } catch (error) {
    directoryDetail = error instanceof Error ? error.message : String(error)
  }
  check(
    "a settings path that is not a file stops the shim",
    directoryDetail.includes("is not usable") && directoryDetail.includes("not a regular file"),
    JSON.stringify(directoryDetail),
  )
}

// 4. The path the shim resolved is the path the daemon is started with — always.
//
// The daemon requires `--settings` and has no compiled policy to fall back on, so
// every spawn must name the file: a spawn without the flag is the defect this
// section exists to catch, and a spawn with a different path than the shim read
// is the same defect wearing a flag.
{
  const recorded = stub("resolved")
  const resolved = resolveSettingsFile(SHIPPED)
  const backend = new Backend(recorded.bin, join(dir, "state"), resolved)
  await backend.call({ verb: "status" }, 5_000)
  const argv = recorded.argv()
  // `$@` excludes `$0`, so the record is [stateDir, "--settings", path]: the
  // binary is the stub and is not part of what the shim chose.
  check(
    "the daemon is always started with --settings and the resolved path",
    argv.length === 3 && argv[1] === "--settings" && argv[2] === resolved,
    JSON.stringify(argv),
  )
  check("the resolved path is absolute", resolved.startsWith("/"), resolved)

  const relative = resolveSettingsFile(`${import.meta.dir}/../project/settings-v3.json`)
  check("a path with .. in it is still resolved absolutely", relative.startsWith("/") && relative === resolved, relative)
}

// ------------------------------------------------------- the loader's own file
//
// The shipped policy's canonical values are embedded here so a loader fault can be
// told apart from a missing file: if the file on disk is absent the acceptance
// assertion is named as pending, but the fixture matrix below still runs against the
// canonical values.

const CANONICAL = {
  version: 3,
  leaf_bound_divisor: 4,
  rollup_bound_divisor: 3,
  frontier_cap: 2,
  nudge_growth_tokens: 8_000,
  min_growth_floor: 8_000,
  min_growth_ratio: 0.45,
  tier_nudge_tokens: { t1: 8_000, t2: 8_000, t3: 20_000 },
  max_context_pressure: 0.75,
  min_pressure_benefit_tokens: 5_000,
  min_pressure_benefit_ratio: 0.01,
  selection: { keep_recent: 3, min_covered: 2, min_release: 0 },
  protected_recent_tokens: 20_000,
  protected_min_rows: 4,
  summary_prompt_chars: 120_000,
  summary_row_chars: 40_000,
  span_target_tokens: 0,
  wide_merge_width: 1,
  summary_max_tokens: 4_000,
  summary_input_share: 0.75,
  summariser_input_tokens: 200_000,
  digest_max_tokens: 2_000,
  digest_text_chars: 4_000,
  digest_reasoning_chars: 2_000,
  digest_tool_input_chars: 2_000,
  digest_tool_head_chars: 1_200,
  digest_tool_tail_chars: 600,
  max_folds_per_turn: 8,
  turn_work_budget_ms: 90_000,
  summariser_timeout_ms: 120_000,
  daemon_request_timeout_ms: 120_000,
  output_reserve_floor: 8_192,
  output_floor_tokens: 1_024,
  admission_margin: 2_048,
  estimator_prior_tokens_per_char: 0.3125,
  estimator_safety_factor: 1.05,
  overflow_step: 1.1,
  max_consecutive_overflows: 3,
  shared_guidance: 0,
  size_gate: "estimate",
  expand_max_tokens: 8_000,
  auto_compression: 0,
  // The pressure profile: today's values, every new fold trigger off.
  detached_folds: 0,
  fold_range_tokens: 0,
  fold_keep_tail_tokens: 0,
  fold_tail_down: 0,
  fold_target_tokens: 0,
  fold_output_floor_tokens: 12_000,
  settle_wait: 0,
  settle_wait_step_tokens: 12_000,
  tier_mass_share: 0,
  models: {
    "openai/gpt-5.1": { kind: "unbounded", framing_bytes: 0, derivation: "provider docs: context 400000; no count endpoint" },
    "anthropic/claude-opus-4-6": { kind: "validated", framing_bytes: 16, derivation: "capture-only; admits the estimated tier" },
  },
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

// 5. The canonical policy is accepted, field by field where it matters.
{
  const settings = parseSettings(clone(CANONICAL))
  check("the canonical policy loads", settings.version === 3)
  check("the admission knobs survive the load", settings.output_reserve_floor === 8_192 && settings.admission_margin === 2_048)
  check("the output floor is read", settings.output_floor_tokens === 1_024)
  check("the summariser input budget is read", settings.summariser_input_tokens === 200_000)
  check("the size gate is read", settings.size_gate === "estimate")
  check("the shared-guidance switch is read", settings.shared_guidance === 0)
  check("the auto-compression switch is read and off", settings.auto_compression === 0)
  check(
    "the fold triggers are read and off in the pressure profile",
    settings.detached_folds === 0 && settings.fold_range_tokens === 0 && settings.fold_keep_tail_tokens === 0 && settings.fold_target_tokens === 0,
  )
  check("the fold output floor and tier mass share are read", settings.fold_output_floor_tokens === 12_000 && settings.tier_mass_share === 0)
  check(
    "the tail-down and settle-wait switches are read and off in the pressure profile",
    settings.fold_tail_down === 0 && settings.settle_wait === 0 && settings.settle_wait_step_tokens === 12_000,
  )
  check("the model policy keeps its kind and framing", settings.models["anthropic/claude-opus-4-6"].kind === "validated" && settings.models["anthropic/claude-opus-4-6"].framing_bytes === 16)
}

// 6. The shipped file, when it is there.
{
  if (existsSync(SHIPPED)) {
    const shipped = await readSettings(SHIPPED)
    check("the shipped file loads", shipped.version === 3)
    check("the shipped file carries the canonical values", JSON.stringify({ ...shipped }) === JSON.stringify({ ...parseSettings(clone(CANONICAL)) }))
  } else {
    pending("settings:shipped-file-loads", `no ${SHIPPED}`)
  }
}

// 7. Every way a policy file can be wrong is refused, by name.
const broken: ReadonlyArray<{ name: string; mutate: (file: Record<string, any>) => void }> = [
  { name: "an unknown key", mutate: (f) => (f.bogus = 1) },
  { name: "a missing key", mutate: (f) => delete f.admission_margin },
  { name: "a missing summariser budget", mutate: (f) => delete f.summariser_input_tokens },
  { name: "a missing output floor", mutate: (f) => delete f.output_floor_tokens },
  { name: "a zero output floor", mutate: (f) => (f.output_floor_tokens = 0) },
  { name: "a wrong type", mutate: (f) => (f.leaf_bound_divisor = "4") },
  { name: "a zero divisor", mutate: (f) => (f.leaf_bound_divisor = 0) },
  { name: "a negative divisor", mutate: (f) => (f.rollup_bound_divisor = -3) },
  { name: "a non-finite number", mutate: (f) => (f.estimator_safety_factor = 1e999) },
  { name: "an unsupported version", mutate: (f) => (f.version = 4) },
  { name: "an unknown size gate", mutate: (f) => (f.size_gate = "certain") },
  { name: "a shared-guidance value that is neither placement", mutate: (f) => (f.shared_guidance = 2) },
  { name: "a missing shared-guidance switch", mutate: (f) => delete f.shared_guidance },
  { name: "an auto-compression value that is neither mode", mutate: (f) => (f.auto_compression = 2) },
  { name: "a missing auto-compression switch", mutate: (f) => delete f.auto_compression },
  { name: "a detached-fold value that is neither mode", mutate: (f) => (f.detached_folds = 2) },
  { name: "a missing detached-fold switch", mutate: (f) => delete f.detached_folds },
  { name: "a missing fold range", mutate: (f) => delete f.fold_range_tokens },
  { name: "a missing fold tail", mutate: (f) => delete f.fold_keep_tail_tokens },
  { name: "a tail-down value that is neither mode", mutate: (f) => (f.fold_tail_down = 2) },
  { name: "a missing tail-down switch", mutate: (f) => delete f.fold_tail_down },
  { name: "a settle-wait value that is neither mode", mutate: (f) => (f.settle_wait = 2) },
  { name: "a missing settle-wait switch", mutate: (f) => delete f.settle_wait },
  { name: "a missing settle-wait step threshold", mutate: (f) => delete f.settle_wait_step_tokens },
  { name: "a negative settle-wait step threshold", mutate: (f) => (f.settle_wait_step_tokens = -1) },
  { name: "a missing fold target", mutate: (f) => delete f.fold_target_tokens },
  { name: "a missing fold output floor", mutate: (f) => delete f.fold_output_floor_tokens },
  { name: "a zero fold output floor", mutate: (f) => (f.fold_output_floor_tokens = 0) },
  { name: "a negative fold tail", mutate: (f) => (f.fold_keep_tail_tokens = -1) },
  { name: "a fold range with no writing target", mutate: (f) => ((f.fold_range_tokens = 20_000), (f.fold_target_tokens = 0)) },
  { name: "a missing tier mass share", mutate: (f) => delete f.tier_mass_share },
  { name: "a tier mass share above the whole", mutate: (f) => (f.tier_mass_share = 1.5) },
  { name: "a negative tier mass share", mutate: (f) => (f.tier_mass_share = -0.1) },
  { name: "a missing span target", mutate: (f) => delete f.span_target_tokens },
  { name: "a missing merge width", mutate: (f) => delete f.wide_merge_width },
  { name: "a one-row selection", mutate: (f) => (f.selection.keep_recent = 1) },
  { name: "a one-row span", mutate: (f) => (f.selection.min_covered = 1) },
  { name: "a zero pressure band", mutate: (f) => (f.max_context_pressure = 0) },
  { name: "an unknown model kind", mutate: (f) => (f.models["openai/gpt-5.1"].kind = "certified") },
  {
    name: "a bounded model with no derivation",
    mutate: (f) => {
      f.models["openai/gpt-5.1"] = { kind: "bounded", framing_bytes: 0, derivation: "" }
    },
  },
  { name: "a share that is not a number", mutate: (f) => (f.max_context_pressure = "0.2") },
  { name: "a step that does not escalate", mutate: (f) => (f.overflow_step = 1) },
  // 1e20 is finite and integral in JavaScript, so the whole-number test alone
  // accepts it; the daemon carries counts as u64 and refuses it as not fitting the
  // machine (project/src/config.rs:431-446). Without the ceiling the two loaders
  // disagree on the same document: the plugin admits, the daemon will not start.
  { name: "a whole number past the machine", mutate: (f) => (f.summary_prompt_chars = 1e20) },
]

for (const item of broken) {
  const file = clone(CANONICAL) as Record<string, any>
  item.mutate(file)
  let message = ""
  try {
    parseSettings(file)
  } catch (error) {
    message = error instanceof Error ? error.message : String(error)
  }
  check(`the loader refuses ${item.name}`, message !== "", JSON.stringify(message))
}

// The version is decided before interpreting fields of an unknown format.
{
  const unsupported = { ...clone(CANONICAL), version: 4, bogus: true }
  let message = ""
  try {
    parseSettings(unsupported)
  } catch (error) {
    message = error instanceof Error ? error.message : String(error)
  }
  const namesVersion = /version 4 is not supported/.test(message)
  const namesKey = /unknown field/.test(message)
  check(
    "an unsupported version is refused before unknown fields",
    namesVersion && !namesKey,
    JSON.stringify(message),
  )
}

// 8. The daemon reads the same policy. Parity is only meaningful against a daemon
// built from the current sources: a stale build is not evidence either way, so the
// assertion is named as pending rather than passing vacuously.
if (!daemonCurrent) {
  pending("settings:daemon-parity", "the built daemon predates the sources, so parity cannot be asserted")
} else {
  const canonicalFile = join(dir, "canonical.json")
  writeFileSync(canonicalFile, JSON.stringify(CANONICAL, null, 2))
  // `refusal` reports the daemon's stderr, which is what names the field it
  // refused; a daemon that accepts the file simply keeps running.
  const verdict = await refusal([join(dir, "state"), "--settings", canonicalFile])
  const acceptedHere = verdict.code === -1 || (verdict.code === 0 && verdict.stderr.trim() === "")
  if (!acceptedHere) {
    // Parity needs a daemon that reads version 3 at all. An older daemon refuses
    // every version-3 fixture for the wrong reason, so the
    // sixteen refusals below would pass without measuring anything. The parity
    // assertion is named as pending instead, with the daemon's own words.
    pending("settings:daemon-parity", `the daemon does not read version 3 yet: ${verdict.stderr.trim().slice(0, 200)}`)
  } else {
    check("the daemon accepts the canonical policy", true)
    // A verdict is not a value. The daemon prints the policy it holds — every share
    // as the exact pair the kernel compares, so `0.45` arrives as 9/20 and not as
    // the nearest double — and that printout is compared field by field against both
    // the document and the policy the shim parsed from it. A field one side accepts
    // and the other drops, or a decimal one side rounds, lands here by name.
    const printed = await printPolicy(canonicalFile)
    let shown: unknown = null
    try {
      shown = JSON.parse(printed.stdout)
    } catch {
      shown = null
    }
    check(
      "the daemon prints the policy it read",
      printed.code === 0 && shown !== null,
      printed.code === 0 ? JSON.stringify(printed.stdout.trim().slice(0, 120)) : printed.stderr.trim(),
    )
    if (shown !== null) {
      const fromDocument = differences(shown, expectedPolicy(CANONICAL))
      check(
        "the daemon's policy equals the document it read",
        fromDocument.length === 0,
        fromDocument.slice(0, 4).join("; "),
      )
      const shimSide = parseSettings(clone(CANONICAL))
      const fromShim = differences(shown, expectedPolicy(shimSide))
      check(
        "the daemon's policy equals the shim's parse of the same file",
        fromShim.length === 0,
        fromShim.slice(0, 4).join("; "),
      )
      // Three numbers moved, and the printout must move with them: a readback that
      // echoes the shipped constants would pass the two comparisons above and fail
      // here.
      const moved = clone(CANONICAL) as Record<string, any>
      moved.leaf_bound_divisor = 7
      moved.max_context_pressure = 0.6
      moved.output_floor_tokens = 2048
      const movedFile = join(dir, "moved.json")
      writeFileSync(movedFile, JSON.stringify(moved, null, 2))
      const again = await printPolicy(movedFile)
      let second: unknown = null
      try {
        second = JSON.parse(again.stdout)
      } catch {
        second = null
      }
      const disagreements =
        second === null ? ["the daemon printed nothing"] : differences(second, expectedPolicy(moved))
      check(
        "the printout follows the file it was given",
        disagreements.length === 0,
        disagreements.slice(0, 4).join("; "),
      )
      // An exponent literal is a decimal like any other: `1e-7` in the file is the
      // pair 1/10000000 in the daemon's printout, and this file must read the same
      // literal the same way rather than throwing on a policy the daemon accepted.
      const exponentDocument = clone(CANONICAL) as Record<string, any>
      exponentDocument.min_pressure_benefit_ratio = 1e-7
      const exponentFile = join(dir, "exponent.json")
      writeFileSync(exponentFile, JSON.stringify(exponentDocument, null, 2))
      const exponentPrinted = await printPolicy(exponentFile)
      let exponentShown: unknown = null
      try {
        exponentShown = JSON.parse(exponentPrinted.stdout)
      } catch {
        exponentShown = null
      }
      const exponentFindings =
        exponentShown === null
          ? ["the daemon printed nothing"]
          : differences(exponentShown, expectedPolicy(exponentDocument))
      check(
        "an exponent-form ratio is read as the pair the daemon prints",
        exponentFindings.length === 0,
        exponentFindings.slice(0, 4).join("; "),
      )
      // The roll-up the campaign tracks: one line saying the daemon's policy is the
      // document's policy, on every field, in the values the kernel compares.
      check(
        "settings:daemon-parity",
        fromDocument.length === 0 && fromShim.length === 0 && disagreements.length === 0 && exponentFindings.length === 0,
        "the daemon holds the policy the document states",
      )
    }
    for (const item of broken) {
      const file = clone(CANONICAL) as Record<string, any>
      item.mutate(file)
      const path = join(dir, `broken-${item.name.replace(/[^a-z]+/gi, "-")}.json`)
      writeFileSync(path, JSON.stringify(file, null, 2))
      const code = await probe([join(dir, "state"), "--settings", path])
      check(`the daemon refuses ${item.name} too`, code !== null && code !== 0, `code ${code === null ? "still running" : code}`)
    }
  }
}

// 9. F12: the hook restates the output limit. The host sizes `options.maxTokens`
// from its unprojected history and never raises it again, so the admitted array
// has to carry the limit it actually leaves. Without this rewrite the wire keeps
// the host's floor, which is the value this check starts from.
{
  const settings = parseSettings(clone(CANONICAL))
  const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
  const messages = [{ id: "m1", role: "user", content: [{ type: "text", text: "hello" }] }]
  const event = {
    sessionID: "ses_limit",
    model,
    messages: structuredClone(messages),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  }
  const deps = {
    backend: {
      call: async () => ({
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: 10,
        target_tokens: 100_000,
        est_tokens: 10,
        moves: [],
        projection: [],
        terminal: { kind: "within" },
      }),
    },
    ctx: {
      session: { context: async () => [{ id: "m1", type: "user", raw: messages[0] }] },
      generate: { text: async () => ({ text: "" }) },
    },
    options: {},
    windows: new Map([["anthropic/claude-opus-4-6", 200_000]]),
    settings,
    enabled: true,
  }
  await handleContext(deps as any, event as any)
  check("the hook raises the host's output floor to the admitted limit", event.options.maxTokens === 32_000, JSON.stringify(event.options))
  check("the hook leaves an admitted request's messages in place", JSON.stringify(event.messages) === JSON.stringify(messages))
}

// P6: the host runs the context hook again after a transport retry with a
// byte-identical body, and a second sync would be a second move against state the
// first invocation already committed. The same request must be answered from
// memory, with the same output limit, without reaching the daemon again.
{
  const settings = parseSettings(clone(CANONICAL))
  const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
  const body = [{ id: "m1", role: "user", content: [{ type: "text", text: "hello" }] }]
  let calls = 0
  const deps = {
    backend: {
      call: async () => {
        calls++
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 10,
          target_tokens: 100_000,
          est_tokens: 10,
          moves: [],
          projection: [],
          terminal: { kind: "within" },
        }
      },
    },
    ctx: {
      session: { context: async () => [{ id: "m1", type: "user", raw: body[0] }] },
      generate: { text: async () => ({ text: "" }) },
    },
    options: {},
    windows: new Map([["anthropic/claude-opus-4-6", 200_000]]),
    settings,
    requests: new Map(),
    enabled: true,
  }
  const first = { sessionID: "ses_retry", model, messages: structuredClone(body), options: { maxTokens: 1_024 }, system: null, tools: null }
  const second = { sessionID: "ses_retry", model, messages: structuredClone(body), options: { maxTokens: 1_024 }, system: null, tools: null }
  await handleContext(deps as any, first as any)
  await handleContext(deps as any, second as any)
  check("a retried request is answered without a second daemon call", calls === 1, `${calls} call(s)`)
  check("the replayed request keeps the admitted output limit", second.options.maxTokens === 32_000, JSON.stringify(second.options))
  check("the replayed request carries the same messages", JSON.stringify(second.messages) === JSON.stringify(first.messages))
}

// 9b. A message list the counters cannot walk has no size, and an empty size is the
// smallest request there is. The hook must refuse it before the daemon is asked, and
// the refusal must say why, so the turn is not admitted on a zero measurement.
{
  const settings = parseSettings(clone(CANONICAL))
  const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
  const circular: any = [{ id: "m1", role: "user", content: [{ type: "text", text: "hello" }] }]
  circular[0].content[0].self = circular[0]
  let calls = 0
  const deps = {
    backend: {
      call: async () => {
        calls++
        return { version: 2, ok: true, verb: "sync", state: "within", tokens: 0, target_tokens: 1, est_tokens: 0, moves: [], projection: [], terminal: { kind: "within" } }
      },
    },
    ctx: {
      session: { context: async () => [{ id: "m1", type: "user", raw: { id: "m1" } }] },
      generate: { text: async () => ({ text: "" }) },
    },
    options: {},
    windows: new Map([["anthropic/claude-opus-4-6", 200_000]]),
    settings,
    requests: new Map(),
    enabled: true,
  }
  const event = { sessionID: "ses_circular", model, messages: circular, options: { maxTokens: 1_024 }, system: null, tools: null }
  let refusal = ""
  let code = ""
  try {
    await handleContext(deps as any, event as any)
  } catch (error) {
    const value = error as { message?: string; code?: string }
    refusal = value.message ?? String(error)
    code = value.code ?? ""
  }
  check("the hook refuses a message list it cannot measure", code === "over_budget", JSON.stringify({ code, refusal: refusal.slice(0, 160) }))
  check("the refusal names the cycle rather than a size", /cannot be measured/.test(refusal) && /cycle/.test(refusal), JSON.stringify(refusal.slice(0, 200)))
  check("an unmeasurable request never reaches the daemon", calls === 0, `${calls} call(s)`)
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
