// G9b: a batched proposal commits several checkpoints as one revision, measured
// through the real plugin → daemon path and not only against the daemon wire.
//
//   bun checks/replay-batch.ts                 (needs project/target/debug/folder-oc2d; ~3 x 20 s)
//   bun checks/replay-batch.ts --base /tmp/work/oc2-batch
//   bun checks/replay-batch.ts --incremental-settings <file>   (informational, see below)
//
// `checks/batching.ts` holds the daemon wire to the batch contract. The end-to-end
// replay could not see that contract at all: its deterministic summariser
// (`checks/support/replay-prod.ts`, `summarise`) answered one body and ignored the
// `=== section N of M ===` headers a cut span asks for, so the daemon refused every
// such answer and retried the span in the frozen single-summary shape. A replay run
// under a batched policy therefore measured the frozen path with a worse cut, which
// reads as "batching does not help" instead of "the stub cannot answer a batch".
// The stub now answers a batched proposal section by section; this check grades that
// promotion and pins three things:
//
//   * batched (`span_target_tokens: 8000`): one summariser call answers every section
//     it was asked for, and one invocation gains several new checkpoint handles at
//     once — contiguous, equal to the number of sections, with one call — while no
//     other invocation shape appears;
//   * frozen (`span_target_tokens: 0`, the shipped file): every call answers one body
//     and no invocation gains more than one handle, so the promotion leaves the
//     baseline path untouched;
//   * negative control (`REPLAY_STUB_UNBATCHED=1` under the batched policy): the same
//     settings with a stub that cannot answer sections commits no multi-handle
//     revision at all. Without this arm the two above could be passing on the policy
//     difference rather than on batching, because a policy file cannot commit two
//     blocks by itself.
//
// The gate cannot go green on a fallback: the batched arm must show at least one
// multi-handle commit, so a run in which the daemon fell back to single summaries
// fails here instead of passing quietly.
//
// The commit revision itself is not on the plugin surface: `plugin/` exposes no
// `commit_rev`/`active_blocks` field, so "one revision" is measured here as one
// invocation gaining several checkpoint envelopes from one summariser call.
// `checks/batching.ts` pins `commit_rev` directly on the daemon wire, where it is
// observable; this check is the end-to-end half of the same claim.
//
// What this check does NOT measure: wall-clock or token cost of a real model, fact
// retention (the stub names the `FACT-n` rows it is shown, but nothing scores them),
// post-fold occupancy and dispatched characters — those are printed as diagnostics
// and never graded, because the proposal states no threshold for them. Of the five
// criteria `PROPOSAL.md` §7 states for "stub three-arm replay at equal L", four are
// graded here: summariser calls no higher than frozen, fewer rollups, a
// dispatched-array common prefix at least as long, and fewer pages to recover a
// planted literal. The fifth — summariser input characters no higher than frozen —
// cannot be measured on stub bodies at all: the stub answers with a body of exactly
// the size it was asked for, so batched's larger per-unit asks inflate its own later
// prompts by construction (its output is 1.76× frozen's) and the sign of that
// comparison is a property of the stub, not of the change. That criterion lives in
// the real-summariser evidence the campaign recorded (on real bodies the same
// comparison reads −4.35 % chars and −26.3 % charged cost); this check instead pins
// the deterministic stub figures as a drift guard and holds the framing claim itself
// — one section per unit, `=== section i of n ===` headers in order and once each,
// one checkpoint-guide element per prompt, per-unit asks summing to no more than the
// shared ask — to the prompts the wire actually carried. `--incremental-settings
// <file> [--incremental-bin <path>]` runs a third arm with the test-only daemon
// switch `FOLDER_OC2_ONE_UNIT=1` (each crossing cut to its first unit, so the proposal
// carries one ordinary single-summary ask through the same code path) and prints its
// numbers without grading them: the proposal names that configuration as the baseline
// batching is measured against, and this check invents no acceptance criterion for
// it. If the binary does not honour the switch the arm says so instead of passing as
// the unbatched configuration.
//
// The frozen arm is the *frozen pair* when `--frozen-triple <dir>` is given: the
// pre-change daemon binary, the plugin tree and the settings file that ship today,
// extracted side by side (`<dir>/folder-oc2d`, `<dir>/plugin/index.ts`,
// `<dir>/project/settings-v3.json`). Without the flag the frozen arm is the same
// build with batching off — a valid comparison, but not the shipped pair, and the
// table says which one ran.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = join(ROOT, "checks", "support", "replay-prod.ts")
const SHIPPED = join(ROOT, "project", "settings-v3.json")
const BASE = flag("base", join(tmpdir(), `acp-replay-batch-${process.pid}`))
const INCREMENTAL = flag("incremental-settings", "")
const INCREMENTAL_BIN = flag("incremental-bin", "")
const TRIPLE = flag("frozen-triple", "")
mkdirSync(BASE, { recursive: true })

/** The frozen pair: pre-change daemon, the plugin tree that ships, the settings
 * file that ships — extracted side by side under one directory. */
const FROZEN_BIN = TRIPLE ? join(TRIPLE, "folder-oc2d") : join(ROOT, "project", "target", "debug", "folder-oc2d")
const FROZEN_PLUGIN = TRIPLE ? join(TRIPLE, "plugin", "index.ts") : join(ROOT, "plugin", "index.ts")
const FROZEN_SETTINGS = TRIPLE ? join(TRIPLE, "project", "settings-v3.json") : SHIPPED

/** One arm of the prose workload: the shape the report's tables use. The seed is
 *  passed explicitly because the recorded stub basis below is keyed by it. */
const SEED = Number(flag("seed", "1"))
const WORKLOAD = ["--workload", "prose", "--turns", "160", "--context", "128000", "--output", "16000", "--seed", String(SEED)]

/** The recorded stub basis, per seed: the summariser input characters each arm
 *  totals under the stub.
 *
 *  This is not an acceptance criterion. A stub answers a batched ask with a body of
 *  exactly the size it was asked for, so batched's larger per-unit asks inflate its
 *  own later prompts by construction — its output is 1.76× the frozen arm's, and
 *  `batched > frozen` here is a property of the stub, not of the change. The
 *  criterion itself lives in the real-summariser evidence the campaign recorded (on
 *  real bodies the same comparison reads −4.35 % chars and −26.3 % charged cost).
 *  What these figures do is pin the deterministic stub run to the character, so a
 *  change to the daemon, the plugin or the harness that moves them has to record
 *  that here instead of quietly re-baselining the claim. A basis is one
 *  configuration: the frozen arm measured on this same build with batching off (no
 *  `--frozen-triple`); a run against the frozen pair compares a different engine
 *  revision and has to record a basis of its own.
 *
 *  Re-recorded for seed 1 when the fold prompt moved to v4 ("Prompt
 *  v4, echo removal before storing, output allowance, and block stamps"). The
 *  previous figures, batched 1048556 and frozen 966134, were reproduced to the
 *  character by building the pre-v4 parent (daemon and kernel both) and
 *  running this same check there: 21 of 21 green. So the move is the v4 change set,
 *  not the harness. Batched 9 calls, frozen 12 calls, both unchanged. The v4 text
 *  alone is about 2.1k characters longer per call, but the stub's later prompts also
 *  carry different replaced-history sizes after the first fold, so the net per-run
 *  delta (-2,342 batched, +13,537 frozen) is not a template-length product.
 *
 *  Re-recorded for seed 1 when the fold prompt moved to v4.1 (the tool bans name
 *  fold_expand and fold_search instead of the retired `compress`). Calls are unchanged
 *  (batched 9, frozen 12); only the prompt text grew: batched +288 characters,
 *  frozen +384, the template wording itself.
 *
 *  Re-recorded for seed 1 when the fold prompt moved to v4.2 (the `Files read:` section
 *  in both templates, item 6). The old figures, batched 1046502 and frozen 980055, were
 *  read from the same check on the v4.1 sources, per call. The new batched total is
 *  1046502 + 9 x 384 = 1049958, every batched fold prompt having grown by exactly 384
 *  characters: the summary template grew by 384 and no computed list was in these rows.
 *  The frozen total is 975261 = 980055 + 4 x 247 (the four rollups, each +247: the rollup
 *  template grew by 247) + 8 folds moved by -5782 in all. A fold that stays on the same
 *  rows gains 384; these folds do not stay put. The larger header leaves 384 fewer
 *  characters for rows, so from the fold at invocation 76 the frozen arm cuts different
 *  spans (its fold invocations move from 76, 91, 108, 123, 138, 154 to 76, 90, 107, 122,
 *  138, 153) and the net for those folds is -8854 characters beyond the template. Calls
 *  are unchanged (batched 9, frozen 12, both arms 4 rollups). */
const STUB_BASIS: Record<number, { batched: number; frozen: number }> = {
  // Re-recorded after the no-tools line went on the first summary attempt: each summary prompt grows by
  // its 55 characters, 9 of them on batched and 12 on frozen (495 and 660 characters).
  // Frozen re-recorded when a one-unit fold moved to the v5.1 template, 77 characters longer than v4.2: its
  // 8 folds grow by 616 characters. Batched folds and merges keep their prompts.
  1: { batched: 1050453, frozen: 976537 },
}

let failures = 0
let passed = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

function flag(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`)
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}

interface Call {
  invocation: number
  kind: string
  target: number
  sections: number
  answered: number
  promptChars: number
  outChars: number
  /** The per-unit asks the prompt's `=== section i of n ===` headers stated, in
   *  document order (`checks/support/replay-prod.ts`, `promptShape`). */
  asked?: Array<{ index: number; total: number; ask: number; bound: number }>
  /** How many `<conversation-checkpoint-guide` elements the prompt carried. */
  guide?: number
}
interface Record_ {
  invocation: number
  newCheckpoints?: number
  sectionsAsked?: number
  sectionsAnswered?: number
  summaries?: number
  checkpoints?: number
  checkpointIds?: string[]
  prefixRows?: number
}

interface Arm {
  tag: string
  out: string
  pass: boolean
  summary: any
  calls: Call[]
  records: Record_[]
}

/** A policy file that differs from the shipped one in the keys given. */
function policy(name: string, overrides: Record<string, unknown>): string {
  const settings = { ...JSON.parse(readFileSync(SHIPPED, "utf8")), ...overrides }
  const path = join(BASE, `settings-${name}.json`)
  writeFileSync(path, JSON.stringify(settings))
  return path
}

/** Run one replay arm and read back what the harness exported about it. */
function arm(tag: string, settings: string, env: Record<string, string> = {}, extra: string[] = []): Arm {
  const out = join(BASE, tag)
  const args = ["bun", ENGINE, ...WORKLOAD, "--settings", settings, "--out", out, "--tag", tag, "--quiet", ...extra]
  const child = Bun.spawnSync({ cmd: args, cwd: ROOT, stdout: "pipe", stderr: "pipe", env: { ...process.env, ...env } })
  const stdout = child.stdout.toString()
  const line = stdout.split("\n").filter((entry) => entry.startsWith("{\"schema\":\"acp-oc2-replay-prod/v1\"")).pop()
  const printed = line ? JSON.parse(line) : { pass: false }
  // The printed line elides `state_bytes`, `daemon_io` and `final_expand` to stay
  // one screen, so the summary that carries the per-handle expansion pages is the
  // file. Reading only the line once made the page-count criterion compare 0 to 0.
  const onDisk = JSON.parse(readFileSync(join(out, "summary.json"), "utf8"))
  const summary = { ...printed, ...onDisk }
  const calls: Call[] = readFileSync(join(out, "summaries.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((entry) => JSON.parse(entry))
  const records: Record_[] = readFileSync(join(out, "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((entry) => JSON.parse(entry))
  const pass = summary.pass === true && child.exitCode === 0
  if (!pass) console.log(`     ${tag}: exit ${child.exitCode}; ${stdout.split("\n").filter((entry) => entry.startsWith("FAIL ")).slice(0, 6).join(" | ") || child.stderr.toString().slice(0, 400)}`)
  return { tag, out, pass, summary, calls, records }
}

function blockId(handle: string): number {
  return Number(/^blk:(\d+)$/.exec(handle)?.[1] ?? -1)
}

/** Invocations that gained more than one checkpoint handle. */
function multiOp(run: Arm): Record_[] {
  return run.records.filter((entry) => (entry.newCheckpoints ?? 0) > 1)
}

try {
  const batched = arm("batched", policy("span-batch", { span_target_tokens: 8000 }))
  const frozen = arm("frozen", FROZEN_SETTINGS, {}, ["--plugin", FROZEN_PLUGIN, "--bin", FROZEN_BIN])
  const control = arm("control-unbatched", policy("span-batch-control", { span_target_tokens: 8000 }), { REPLAY_STUB_UNBATCHED: "1" })

  // --- batched: one call answers every section, one revision stands them all ---
  const episodes = multiOp(batched)
  check("the batched arm runs green", batched.pass, `${batched.summary.folds} fold(s), highest block ${batched.summary.highest_block}`)
  check(
    "the daemon asked for several sections and the stub answered them, in the batched arm",
    batched.calls.length > 0 && batched.calls.every((call) => call.sections > 1 ? call.answered === call.sections : call.answered === 1),
    batched.calls.map((call) => `${call.invocation}:${call.answered}/${call.sections}`).join(" "),
  )
  check(
    "at least one invocation commits several checkpoints at once",
    episodes.length > 0,
    episodes.length ? `${episodes.length} multi-block commit(s)` : "none — the daemon fell back to single summaries",
  )
  check(
    "each multi-block commit is one summariser call answering every section it was asked for",
    episodes.every((entry) => entry.summaries === 1 && (entry.sectionsAsked ?? 0) > 1 && entry.sectionsAnswered === entry.sectionsAsked && entry.newCheckpoints === entry.sectionsAsked),
    episodes.map((entry) => `inv ${entry.invocation}: new=${entry.newCheckpoints} asked=${entry.sectionsAsked} answered=${entry.sectionsAnswered} calls=${entry.summaries}`).join("; "),
  )
  check(
    "the handles a batch stands are contiguous and every earlier handle is still carried",
    episodes.every((entry) => {
      const ids = (entry.checkpointIds ?? []).map(blockId)
      const last = ids.slice(-(entry.newCheckpoints ?? 0))
      return ids.length === (entry.checkpoints ?? 0) && last.every((id, at) => id === (last[0] ?? -1) + at) && last[0] > 0
    }),
    episodes.map((entry) => (entry.checkpointIds ?? []).slice(-(entry.newCheckpoints ?? 0)).join(",")).join(" | "),
  )
  check(
    "the batched arm never gains several handles from several calls in one invocation",
    batched.records.every((entry) => (entry.newCheckpoints ?? 0) <= 1 || entry.summaries === 1),
    "",
  )

  // --- the framing claim itself, on the prompts the wire carried -------------
  //
  // The answer the stub writes is derived from the headers it is shown, so a check
  // that only grades the answer grades its own instrument. These hold the request:
  // one header per unit and one unit per checkpoint, the headers in order and once
  // each, the guide stated once rather than once per section, and the per-unit asks
  // a split of the one ask the prompt states.
  const sectioned = batched.calls.filter((call) => (call.asked?.length ?? 0) > 1)
  check(
    "every batched fold prompt carries one `=== section i of n ===` header per unit, in order, once each",
    sectioned.length > 0 &&
      sectioned.every((call) => {
        const asked = call.asked ?? []
        return asked.every((unit, at) => unit.total === asked.length && unit.index === at + 1)
      }),
    sectioned.map((call) => `inv ${call.invocation}: ${(call.asked ?? []).map((unit) => `${unit.index}/${unit.total}`).join(" ")}`).join("; ") ||
      "no prompt carried section headers — nothing to check",
  )
  check(
    "each batched fold prompt carries exactly one section per checkpoint its invocation stands",
    sectioned.length > 0 &&
      sectioned.every((call) => (batched.records.find((entry) => entry.invocation === call.invocation)?.newCheckpoints ?? 0) === (call.asked ?? []).length) &&
      episodes.every((entry) => sectioned.some((call) => call.invocation === entry.invocation)),
    episodes
      .map((entry) => {
        const call = sectioned.find((candidate) => candidate.invocation === entry.invocation)
        return `inv ${entry.invocation}: ${call?.asked?.length ?? 0} section(s) for ${entry.newCheckpoints} checkpoint(s)`
      })
      .join("; "),
  )
  const guideCounts = [...new Set(batched.calls.map((call) => call.guide ?? 0))]
  check(
    "no prompt states the checkpoint guide twice, and a batch states it no more often than a single fold",
    guideCounts.length === 1 && guideCounts[0] <= 1,
    `${guideCounts.join("/")} guide element(s) per prompt across ${batched.calls.length} prompt(s)`,
  )
  check(
    "the per-unit asks are a split of the one ask the prompt states",
    sectioned.length > 0 && sectioned.every((call) => (call.asked ?? []).reduce((sum, unit) => sum + unit.ask, 0) <= call.target),
    sectioned.map((call) => `inv ${call.invocation}: ${(call.asked ?? []).reduce((sum, unit) => sum + unit.ask, 0)} of ${call.target}`).join("; ") ||
      "no prompt carried section headers — nothing to check",
  )

  // --- frozen: the promotion leaves the unbatched path as it was --------------
  const frozenEpisodes = multiOp(frozen)
  check("the frozen arm runs green", frozen.pass, `${frozen.summary.summary_calls} summariser call(s), highest block ${frozen.summary.highest_block}`)
  check(
    "the frozen policy never asks for sections, and every call answers one body",
    frozen.calls.length > 0 && frozen.calls.every((call) => call.sections === 0 && call.answered === 1),
    frozen.calls.map((call) => `${call.invocation}:${call.answered}/${call.sections}`).join(" "),
  )
  check(
    "no invocation gains more than one checkpoint under the frozen policy",
    frozenEpisodes.length === 0,
    `${frozenEpisodes.length} multi-block commit(s)`,
  )

  // --- control: the same policy without a stub that can answer a batch -------
  check("the negative control runs green", control.pass, `${control.summary.summary_calls} summariser call(s), highest block ${control.summary.highest_block}`)
  check(
    "the same policy commits no multi-block revision when the stub cannot answer sections",
    multiOp(control).length === 0 && (control.summary.highest_block ?? 0) >= 2,
    `${multiOp(control).length} multi-block commit(s), highest block ${control.summary.highest_block} — folds still happen, one block at a time`,
  )
  check(
    "the control differs from the batched arm only in the stub, not in the policy",
    control.summary.policy?.sha256 === batched.summary.policy?.sha256,
    `${control.summary.policy?.sha256 ?? "?"} vs ${batched.summary.policy?.sha256 ?? "?"}`,
  )

  // --- the proposal's own five criteria, graded against the frozen arm ------
  //
  // `PROPOSAL.md` §7 states them for this replay: calls and summariser input
  // characters no higher than frozen, fewer rollups, a dispatched-array common
  // prefix at least as long, and fewer pages to recover a planted literal. The
  // arm compared against is the frozen pair when `--frozen-triple` is given.
  const measure = (run: Arm) => {
    const prompt = run.calls.reduce((sum, call) => sum + (call.promptChars ?? 0), 0)
    const shared = run.records.map((entry) => entry.prefixRows).filter((rows): rows is number => typeof rows === "number").sort((a, b) => a - b)
    const pages = ((run.summary.final_expand ?? []) as Array<{ pages?: number }>).map((entry) => entry.pages ?? 0)
    return {
      calls: run.calls.length,
      prompt,
      rollups: Number(run.summary.rollups ?? 0),
      lcpMean: shared.length ? shared.reduce((sum, rows) => sum + rows, 0) / shared.length : 0,
      lcpMedian: shared.length ? shared[Math.floor(shared.length / 2)] : 0,
      pageMean: pages.length ? pages.reduce((sum, page) => sum + page, 0) / pages.length : 0,
      pageMax: pages.length ? Math.max(...pages) : 0,
    }
  }
  const before = measure(frozen)
  const after = measure(batched)
  const base = TRIPLE ? `frozen pair (${TRIPLE})` : "frozen policy on this build (no --frozen-triple)"
  check(
    "the batched arm needs no more summariser calls than frozen",
    after.calls <= before.calls,
    `${after.calls} vs ${before.calls} — ${base}`,
  )
  // The fifth `PROPOSAL.md` criterion — summariser input characters — is not
  // asserted on its sign: a stub answers with a body of exactly the asked size, so
  // batched's larger asks inflate its own later prompts (see `STUB_BASIS`). What is
  // asserted is that the recorded stub figures have not moved, to the character.
  const basis = STUB_BASIS[SEED]
  check(
    "the stub char basis is the recorded one for this seed (a drift guard, not a criterion)",
    basis !== undefined && after.prompt === basis.batched && before.prompt === basis.frozen,
    `seed ${SEED}: batched ${after.prompt} chars (recorded ${basis ? basis.batched : "no basis for this seed"}),` +
      ` frozen ${before.prompt} (recorded ${basis ? basis.frozen : "none"}) — ${base}` +
      (TRIPLE ? `; the basis was recorded on this build with batching off, and this run compared against the frozen pair, so it needs a basis of its own` : ""),
  )
  check(
    "the batched arm retires its blocks into fewer rollups than frozen",
    after.rollups < before.rollups,
    `${after.rollups} vs ${before.rollups} rollup(s) — ${base}`,
  )
  check(
    "the dispatched-array common prefix is at least as long as frozen",
    after.lcpMean >= before.lcpMean && after.lcpMedian >= before.lcpMedian,
    `mean ${after.lcpMean.toFixed(1)} vs ${before.lcpMean.toFixed(1)}, median ${after.lcpMedian} vs ${before.lcpMedian} rows — ${base}`,
  )
  check(
    "a planted literal needs no more expansion pages than under frozen",
    before.pageMean > 0 && after.pageMax > 0 && after.pageMean <= before.pageMean && after.pageMax <= before.pageMax,
    `mean ${after.pageMean.toFixed(2)} vs ${before.pageMean.toFixed(2)}, max ${after.pageMax} vs ${before.pageMax} page(s) — ${base}` +
      (before.pageMean > 0 ? "" : " (no handle was expanded: the page count was not measured, so this cannot pass)"),
  )

  // --- the numbers the report quotes, printed rather than asserted ----------
  //
  // Provenance first: the numbers below belong to this engine revision and the
  // policy files the run recorded, so a later reader can tell which harness
  // produced them instead of trusting the report's prose.
  const engineHash = new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex")
  console.log(`     engine           ${ENGINE}`)
  console.log(`     engine sha256    ${engineHash}`)
  console.log(`     frozen arm       ${TRIPLE ? `pre-change daemon + HEAD plugin + HEAD settings (${TRIPLE})` : "this build with batching off (pass --frozen-triple <dir> for the shipped pair)"}`)
  for (const run of [frozen, batched, control]) {
    const prompt = run.calls.reduce((sum, call) => sum + (call.promptChars ?? 0), 0)
    const out = run.calls.reduce((sum, call) => sum + (call.outChars ?? 0), 0)
    const shared = run.records.map((entry) => entry.prefixRows).filter((rows): rows is number => typeof rows === "number")
    const mean = shared.length ? shared.reduce((sum, rows) => sum + rows, 0) / shared.length : 0
    const zeros = shared.filter((rows) => rows === 0).length
    const expand = (run.summary.final_expand ?? []) as Array<{ pages?: number; ok?: boolean }>
    const pages = expand.map((entry) => entry.pages ?? 0)
    const recoverable = run.summary.recoverable ?? {}
    const hard = run.summary.hard_budget_est_tokens ?? 0
    const occupancy = hard > 0 ? ((run.summary.final?.est ?? 0) / hard) * 100 : 0
    console.log(
      `     ${run.tag.padEnd(16)} calls ${String(run.calls.length).padStart(3)}  prompt ${String(prompt).padStart(7)} chars  out ${String(out).padStart(6)}` +
        `  blocks ${String(run.summary.highest_block ?? 0).padStart(3)}  multi-op ${String(multiOp(run).length).padStart(2)}`,
    )
    console.log(
      `     ${"".padEnd(16)} lcp rows mean ${mean.toFixed(1).padStart(5)} min ${String(shared.length ? Math.min(...shared) : 0).padStart(3)} zeros ${String(zeros).padStart(2)}/${shared.length}` +
        `  dispatched ${String(run.summary.final?.messages ?? 0).padStart(3)} msgs, ${String(run.summary.final?.chars ?? 0).padStart(6)} chars`,
    )
    console.log(
      `     ${"".padEnd(16)} occupancy ${occupancy.toFixed(1).padStart(5)} % (${run.summary.final?.est ?? 0}/${hard} est, diagnostic only)` +
        `  checkpoints ${String(run.summary.final?.checkpoints ?? 0).padStart(3)}  expand ${String(expand.length).padStart(3)} handle(s), ${String(pages.reduce((sum, page) => sum + page, 0)).padStart(3)} page(s), max ${String(pages.length ? Math.max(...pages) : 0).padStart(2)}`,
    )
    console.log(
      `     ${"".padEnd(16)} recoverable ${recoverable.ok ?? "?"}/${recoverable.checked ?? "?"} row(s) (planted literal), ${String(pages.length ? Math.max(...pages) : 0)} page(s) worst` +
        `  settings sha256 ${run.summary.policy?.sha256 ?? "?"}  runs ${run.out}`,
    )
  }
  console.log("     note: occupancy, lcp rows and page counts above are measurements of this stub run")

  // --- third arm, informational: needs the test-only daemon knob ---------------
  // `FOLDER_OC2_ONE_UNIT=1` cuts each crossing to its FIRST unit, so the proposal
  // carries one ordinary single-summary ask through the same code path. It is not
  // graded here: the proposal names it as the configuration batching is measured
  // against, and a call count is the only figure it produces.
  if (INCREMENTAL) {
    const third = arm("incremental", INCREMENTAL, { FOLDER_OC2_ONE_UNIT: "1" }, INCREMENTAL_BIN ? ["--bin", INCREMENTAL_BIN] : [])
    const thirdPrompt = third.calls.reduce((sum, call) => sum + call.promptChars, 0)
    const thirdMulti = multiOp(third).length
    const thirdSections = third.calls.filter((call) => (call.sections ?? 0) > 1).length
    console.log(
      `     incremental (informational, not graded) calls ${third.calls.length}  prompt ${thirdPrompt} chars` +
        `  rollups ${third.calls.filter((call) => call.kind === "rollup").length}  blocks ${third.summary.highest_block ?? 0}` +
        `  multi-op ${thirdMulti}  sectioned call(s) ${thirdSections}  pass ${third.pass}  run ${third.out}`,
    )
    if (thirdSections > 0) {
      console.log("     the daemon did not honour FOLDER_OC2_ONE_UNIT (it still proposed sections), so this is not the unbatched arm")
    }
  } else {
    console.log("     incremental      not run — pass --incremental-settings <file> once the daemon can offer one cut unit per proposal")
  }
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
}

console.log(`replay-batch: ${passed} ok, ${failures} failed (${BASE})`)
process.exit(failures === 0 ? 0 : 1)
