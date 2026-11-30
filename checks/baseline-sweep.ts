// Non-ledger baseline sweep: the policies a ledger projection has to be compared
// *against*, measured on one seeded history through the G9 matrix.
//
//   bun checks/baseline-sweep.ts
//   bun checks/baseline-sweep.ts --base /tmp/work/oc2-baseline-sweep
//
// `2026-11-30-acp-oc2-ledger-context-projections` spec § Parallel work (user story
// 25) makes the non-ledger baselines a precondition for attributing any gain to
// ledger reuse: tuned occupancy bands, lazy folding and batched spans are the three
// policy-level ways to shrink a dispatch without a ledger, and a ledger number that
// does not beat them is not evidence of anything. The five arms live in the matrix
// (`checks/support/replay-prod-arms.ts`, category "non-ledger baselines"), so the
// gate already grades them; this check runs the same five through the same matrix
// and reports what the gate cannot: cost, common prefix, recovery pages and the
// cache-break-even floor.
//
// What is graded here:
//
//   * the five arms run green on identical seeded histories — every arm sees the
//     same unfolded host array, asserted from the harness's own `hostEst` sums, so a
//     difference between two arms below is a policy difference and nothing else;
//   * `breakEvenFloor` reproduces the spec's `L*` on hand-computed inputs, including
//     the `R <= S` case where no lifetime repays the fold;
//   * every arm folds at least once and states the tail behind its newest envelope,
//     because `L*` is not computable without `T_tail` and a silently missing input
//     would make the per-arm column compare nothing to nothing;
//   * the summariser answered every arm, and every arm recovered a planted literal
//     through at least one expansion page.
//
// What is NOT measured, and is reported as a gap instead of being invented:
// prefix-cache hit rates (`summary.cache` is literal zeros — the stub cannot tell
// a cache hit from a miss, so no cost claim here rests on reuse), `C_step` and
// `C_recon` (the spec's formula stops before them; the floor printed here is a lower
// bound), and any real model's answer quality. The two prices are assumptions: no
// price constant exists in this repository, so they are named in the output and the
// sensitivity to the write/cached ratio is printed beside the floor.

import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { breakEvenFloor } from "./support/cache-floor.ts"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = join(ROOT, "checks", "support", "replay-prod.ts")
const BASE = flag("base", "") || mkdtempSync(join(tmpdir(), "acp-baseline-sweep-"))
mkdirSync(BASE, { recursive: true })

/** The engine and the two policy fixtures must still exist when the matrix has
 *  finished. Each arm is a child of the matrix that re-reads `checks/support/`
 *  and its `--settings` file minutes into the run, so a checker that finds the
 *  checkout replaced halfway through reports a policy failure for what is really
 *  a staging race. The lane runner extracts a fresh checkout over the old one on
 *  every invocation and holds no lock, so two concurrent runs of the same lane
 *  delete each other's tree; that produced `no verdict line from the child
 *  (exit 1)` and `error: Module not found "checks/support/replay-prod.ts"` here.
 *  Naming it as its own condition keeps the cause visible instead of letting it
 *  masquerade as an intermittent arm failure. */
const REQUIRED = [ENGINE, join(ROOT, "checks", "fixtures", "sweep", "lazy.json"), join(ROOT, "checks", "fixtures", "sweep", "batch.json")]
/** The engine's content before the matrix starts, so a replacement is provable
 *  rather than assumed. Captured here, before any child is spawned. */
const engineBefore = existsSync(ENGINE) ? new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex") : null

/** The five arms, in the order the report prints them. Each names a policy
 *  difference and nothing else: they share workload, turn count, window and seed
 *  (`checks/support/replay-prod-arms.ts`). */
const ARMS = ["baseline-shipped", "baseline-band-soft", "baseline-band-hard", "baseline-lazy", "baseline-batch"]

/** Stated prices, USD per million input tokens, for a route whose cached reads are
 *  a third of the uncached write. The floor is a ratio, so the absolute scale
 *  cancels; what matters is `(p_w − p_c) / p_c` = 2, and the sensitivity table below
 *  prints the floor at ratios 1, 2 and 4 so a reader on a different tariff can read
 *  the number off it. No price constant exists in this repository. */
const PRICE = { cached: 0.1, write: 0.3 }

/** The same tariff as the exact ratio it is. `0.3 / 0.1` in binary floating point is
 *  `2.9999999999999996`, which is enough to move a hand-computed `L*` of 4 to
 *  3.9999999999999996 and the first paying lifetime from 5 to 4 — so the formula is
 *  fed prices in units of `p_c` and the printed dollars stay a label. */
const UNIT = { cached: 1, write: 3 }
const RATIO = UNIT.write / UNIT.cached - 1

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

// ---------------------------------------------------------------------------
// The formula, against numbers a reader can check by hand
// ---------------------------------------------------------------------------
//
// `ΔC_in = L (R − S) p_c − (S + T_tail)(p_w − p_c)` is the spec's cost model for
// replacing `R` tokens with `S` ahead of an unchanged tail `T_tail`, and
// `L* = ((S + T_tail)/(R − S))·((p_w − p_c)/p_c)` is where it reaches zero.
{
  const pC = UNIT.cached
  const pW = UNIT.write
  // 100k → 60k with a 20k tail: (60k + 20k)/40k = 2, times ratio 2 = L* 4.
  const flat = breakEvenFloor({ R: 100_000, S: 60_000, tail: 20_000, pWrite: pW, pCached: pC })
  check(
    "the floor reproduces the spec's L* on a hand-computed fold",
    flat.eligible && Math.abs(flat.calls - 4) < 1e-9 && flat.lifetime === 5,
    `R 100000 → S 60000, tail 20000, (p_w−p_c)/p_c ${RATIO}: L* ${flat.eligible ? flat.calls : "ineligible"}, pays at ${flat.eligible ? flat.lifetime : "-"} call(s)`,
  )
  // `L = L*` breaks even exactly: the first paying lifetime is strictly longer.
  {
    const gain = (lifetime: number) => lifetime * (100_000 - 60_000) * pC - (60_000 + 20_000) * (pW - pC)
    check(
      "the shortest paying lifetime is one call past exact break-even",
      flat.eligible && gain(flat.lifetime) > 0 && gain(flat.lifetime - 1) <= 0,
      flat.eligible ? `L* ${flat.lifetime - 1}: ${gain(flat.lifetime - 1)} p_c-units, L ${flat.lifetime}: +${gain(flat.lifetime)} p_c-units` : "no lifetime",
    )
  }
  // The ineligible cases: no shrink, so no lifetime repays the write.
  const same = breakEvenFloor({ R: 60_000, S: 60_000, tail: 20_000, pWrite: pW, pCached: pC })
  const grew = breakEvenFloor({ R: 40_000, S: 60_000, tail: 20_000, pWrite: pW, pCached: pC })
  check(
    "a fold that keeps or grows the dispatch is ineligible, not infinite",
    !same.eligible && !grew.eligible && /no per-call saving/.test(same.reason) && /no per-call saving/.test(grew.reason),
    `R = S: ${same.eligible ? "eligible" : same.reason}; R < S: ${grew.eligible ? "eligible" : grew.reason}`,
  )
  // A write no dearer than a cached read is not a bet: the first call pays.
  const free = breakEvenFloor({ R: 100_000, S: 60_000, tail: 20_000, pWrite: pC, pCached: pC })
  check(
    "when the write is no dearer than a cached read the fold pays on the first call",
    free.eligible && free.calls === 0 && free.lifetime === 1,
    `p_w = p_c: ${free.eligible ? `L* ${free.calls}, pays at ${free.lifetime}` : free.reason}`,
  )
  // A free cached read or a nonsense price is refused rather than divided by.
  const broken = breakEvenFloor({ R: 100_000, S: 60_000, tail: 20_000, pWrite: pW, pCached: 0 })
  const nan = breakEvenFloor({ R: Number.NaN, S: 60_000, tail: 20_000, pWrite: pW, pCached: pC })
  check(
    "an undefined price or a non-finite input is refused with a reason",
    !broken.eligible && /p_c must be positive/.test(broken.reason) && !nan.eligible && /not a finite number/.test(nan.reason),
    `${broken.eligible ? "eligible" : broken.reason}; ${nan.eligible ? "eligible" : nan.reason}`,
  )
}

// ---------------------------------------------------------------------------
// The sweep: one matrix invocation, five arms, one seeded history
// ---------------------------------------------------------------------------
interface Call {
  invocation: number
  kind: string
  promptChars: number
  outChars: number
}
interface Run {
  tag: string
  out: string
  summary: any
  calls: Call[]
  records: any[]
}

const child = Bun.spawnSync({
  cmd: ["bun", ENGINE, "--matrix", "--only", ARMS.join(","), "--base", BASE, "--jobs", "1"],
  cwd: ROOT,
  stdout: "pipe",
  stderr: "pipe",
})
const stdout = child.stdout.toString()
const stderr = child.stderr.toString()
const verdicts = stdout.split("\n").filter((line) => line.startsWith("ok  ") || line.startsWith("FAIL "))
// The arms run one at a time (`--jobs 1`): determinism is worth more than wall
// clock here, and five short arms do not need the fan-out. They are also
// independent by construction — each gets its own `--out` directory under BASE.
//
// The one thing they cannot own is the checkout they are started from. A lane
// runner that re-stages the tree (`rm -rf` + re-extract) while this check is in
// flight deletes the engine and the fixtures under the children, which then exit
// with `Module not found` and print no verdict line at all — indistinguishable,
// in the verdict text alone, from an arm that genuinely failed. That is a harness
// failure and it must be *named*, not counted as a red arm, so the required files
// and the engine's content are compared after the matrix returns.
const surviveMissing = REQUIRED.filter((path) => !existsSync(path))
const engineAfter = existsSync(ENGINE) ? new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex") : null
const replaced = surviveMissing.length > 0 || (engineBefore !== null && engineAfter !== engineBefore)
check(
  "the checkout was not replaced under the run",
  !replaced,
  replaced
    ? `the checkout changed while the sweep ran (${surviveMissing.length > 0 ? `missing: ${surviveMissing.map((path) => path.slice(ROOT.length + 1)).join(", ")}` : "the engine's content changed"}) — a concurrent re-staging of this lane deletes the tree under the children, so a missing verdict line is a harness failure and not an arm result; let this lane run alone`
    : `${REQUIRED.length} required file(s) still present with the engine at ${engineBefore?.slice(0, 12) ?? "?"}`,
)
check(
  "the matrix ran every baseline arm",
  verdicts.length === ARMS.length,
  `${verdicts.length}/${ARMS.length} verdict line(s)` + (verdicts.length === ARMS.length ? "" : ` — ${stdout.split("\n").slice(-4).join(" | ") || stderr.slice(0, 400)}`),
)
const red = verdicts.filter((line) => line.startsWith("FAIL "))
check(
  "every baseline arm is green under its own policy",
  red.length === 0 && /^REPLAY MATRIX PASS/m.test(stdout),
  red.length ? red.join(" | ") : "REPLAY MATRIX PASS",
)
// Nothing below can be measured from a tree that disappeared: say why and stop,
// rather than dereferencing a summary.json that was never written (which would
// report a stack trace where a cause belongs).
if (replaced) {
  console.log(`baseline-sweep: ${passed} ok, ${failures} failed (${BASE}) — the run was destroyed by a concurrent re-staging of this checkout; nothing was measured`)
  process.exit(1)
}

function readArm(tag: string): Run {
  const out = join(BASE, tag)
  const summary = JSON.parse(readFileSync(join(out, "summary.json"), "utf8"))
  const calls = readFileSync(join(out, "summaries.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
  const records = readFileSync(join(out, "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
  return { tag, out, summary, calls, records }
}
const runs = ARMS.map(readArm)

// The histories must be identical, or the comparison below compares workloads. The
// host array is built before any projection, so its estimated size per invocation is
// the one number that cannot legitimately differ between two policies.
const hostSignature = runs.map((run) => run.records.map((record) => record.hostEst).join(","))
check(
  "every arm saw the same seeded host history",
  hostSignature.every((sig) => sig === hostSignature[0]) && new Set(hostSignature[0]).size > 1,
  `${runs.length} arm(s), ${runs[0].records.length} invocation(s), host est ${runs[0].records.reduce((sum: number, record: any) => sum + (record.hostEst ?? 0), 0)} tokens in total`,
)

// ---------------------------------------------------------------------------
// Per-arm measurement
// ---------------------------------------------------------------------------
interface Measured {
  tag: string
  out: string
  folds: number
  calls: number
  dispatchedEst: number
  promptChars: number
  outChars: number
  prefixRows: number
  prefixEst: number
  prefixZeros: number
  pages: number[]
  floor: Array<{ invocation: number; R: number; S: number; tail: number; calls: number; lifetime: number }>
  ineligible: Array<{ invocation: number; reason: string }>
  missingTail: number[]
}

function measure(run: Run): Measured {
  const folders = run.records.filter((record) => (record.newCheckpoints ?? 0) > 0 && record.dispatchedEst !== undefined)
  const floor: Measured["floor"] = []
  const ineligible: Measured["ineligible"] = []
  const missingTail: number[] = []
  for (const record of folders) {
    const tail = record.tailBehindEst
    if (typeof tail !== "number") {
      missingTail.push(record.invocation)
      continue
    }
    const result = breakEvenFloor({
      R: record.hostEst,
      S: record.dispatchedEst,
      tail,
      pWrite: UNIT.write,
      pCached: UNIT.cached,
    })
    if (result.eligible) floor.push({ invocation: record.invocation, R: record.hostEst, S: record.dispatchedEst, tail, calls: result.calls, lifetime: result.lifetime })
    else ineligible.push({ invocation: record.invocation, reason: result.reason })
  }
  const prefixed = run.records.filter((record) => typeof record.prefixRows === "number")
  const expand = (run.summary.final_expand ?? []) as Array<{ pages?: number }>
  return {
    tag: run.tag,
    out: run.out,
    folds: folders.length,
    calls: run.calls.length,
    dispatchedEst: run.records.reduce((sum: number, record: any) => sum + (record.dispatchedEst ?? 0), 0),
    promptChars: run.calls.reduce((sum, call) => sum + (call.promptChars ?? 0), 0),
    outChars: run.calls.reduce((sum, call) => sum + (call.outChars ?? 0), 0),
    prefixRows: prefixed.reduce((sum, record) => sum + record.prefixRows, 0) / Math.max(1, prefixed.length),
    prefixEst: prefixed.reduce((sum, record) => sum + (record.prefixEst ?? 0), 0) / Math.max(1, prefixed.length),
    prefixZeros: prefixed.filter((record) => record.prefixRows === 0).length,
    pages: expand.map((entry) => entry.pages ?? 0),
    floor,
    ineligible,
    missingTail,
  }
}
const measured = runs.map(measure)
const median = (values: number[]) => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0)

check(
  "every arm folds at least once and states the tail behind its newest envelope",
  measured.every((arm) => arm.folds > 0 && arm.missingTail.length === 0),
  measured.map((arm) => `${arm.tag}: ${arm.folds} fold(s)${arm.missingTail.length ? `, ${arm.missingTail.length} without T_tail` : ""}`).join("; "),
)
check(
  "every fold in every arm shrinks the dispatch, so the floor is a number rather than an ineligibility",
  measured.every((arm) => arm.ineligible.length === 0 && arm.floor.length === arm.folds),
  measured.map((arm) => `${arm.tag}: ${arm.floor.length}/${arm.folds}`).join("; "),
)
check(
  "every arm called the summariser and recovered a planted literal through expansion pages",
  measured.every((arm) => arm.calls > 0) && measured.every((arm) => arm.pages.length > 0 && Math.max(...arm.pages) > 0),
  measured.map((arm) => `${arm.tag}: ${arm.calls} call(s), ${arm.pages.length} handle(s), max ${arm.pages.length ? Math.max(...arm.pages) : 0} page(s)`).join("; "),
)

// ---------------------------------------------------------------------------
// The report's table, printed so it can be pasted and reproduced
// ---------------------------------------------------------------------------
//
// Provenance first: these numbers belong to this engine revision and these policy
// files, and a reader has to be able to tell which harness produced them.
const engineHash = new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex")
console.log(`     engine            ${ENGINE}`)
console.log(`     engine sha256     ${engineHash}`)
console.log(`     command           bun checks/support/replay-prod.ts --matrix --only ${ARMS.join(",")} --base ${BASE}`)
console.log(`     history           live28, 28 turns, --seed 1, --context 200000 --output 32000 (shipped settings-v3.json)`)
console.log(`     prices            p_w ${PRICE.write} / M tokens, p_c ${PRICE.cached} / M tokens, (p_w−p_c)/p_c = ${RATIO}`)
console.log(`     seeds             --seed 1 for all five arms (set in the arm args, so the history is the same for every policy) and no other entropy source: the stub summariser is deterministic`)
console.log("")
console.log("     | arm | dispatched est | summariser calls | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) | pays at (call) |")
console.log("     |---|---|---|---|---|---|---|---|---|---|---|---|")
for (const arm of measured) {
  const calls = median(arm.floor.map((entry) => entry.calls))
  const life = median(arm.floor.map((entry) => entry.lifetime))
  const pagesMax = arm.pages.length ? Math.max(...arm.pages) : 0
  const pagesSum = arm.pages.reduce((sum, page) => sum + page, 0)
  console.log(
    `     | ${arm.tag} | ${arm.dispatchedEst} | ${arm.calls} | ${arm.promptChars} | ${arm.outChars} | ${arm.prefixRows.toFixed(1)} | ${arm.prefixEst.toFixed(0)} | ${arm.prefixZeros} | ${pagesMax} / ${pagesSum} | ${arm.folds} | ${calls.toFixed(2)} | ${life} |`,
  )
}
console.log("")
console.log("     sensitivity — L* on each arm's median fold at other write/cached ratios:")
for (const ratio of [1, 2, 4]) {
  const row = measured.map((arm) => {
    const m = median(arm.floor.map((entry) => entry.calls))
    // calls = ((S + tail)/(R − S)) · ratio, so rescale the measured floor by ratio/RATIO.
    return `${arm.tag} ${(m * (ratio / RATIO)).toFixed(1)}`
  })
  console.log(`     (p_w−p_c)/p_c = ${ratio}: ${row.join(", ")}`)
}
console.log("")
for (const arm of measured) {
  const worst = arm.floor.reduce((max, entry) => (entry.calls > max.calls ? entry : max), arm.floor[0])
  if (!worst) continue
  console.log(
    `     ${arm.tag}: worst fold inv ${worst.invocation} R ${worst.R} → S ${worst.S}, T_tail ${worst.tail}, L* ${worst.calls.toFixed(2)} → pays at ${worst.lifetime} reuses; run ${arm.out}`,
  )
}
console.log(`     note: prefix-cache hits are not measured (summary.cache is literal zeros under the stub); L* stops before C_step and C_recon and is therefore a lower bound`)
console.log(`     runs              ${BASE}`)

console.log(`baseline-sweep: ${passed} ok, ${failures} failed (${BASE})`)
process.exit(failures === 0 ? 0 : 1)
