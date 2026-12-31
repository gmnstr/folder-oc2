// Purpose-built policy files for checks whose fixtures are smaller than the
// shipped gates.
//
// Run: imported by checks, not a check itself.
//
// The shipped policy states its growth and benefit gates in absolute tokens
// (`nudge_growth_tokens` 8000, `min_growth_floor` 8000, `min_pressure_benefit_tokens`
// 5000, `tier_nudge_tokens` 8000/8000/20000). Those numbers are chosen for real
// conversations; a check that syncs nine rows against a 1000-token target can never
// grow by eight thousand tokens, so the daemon answers `not_converged` with
// `certificate.reason: "benefit_below_floor"` and none of the move machinery the
// check exists to exercise is reachable.
//
// Before the daemon required `--settings` these checks started it without one and
// therefore ran the compiled constants, which had no such gates. That is the policy
// composition defect (N5/O1), not a property of the moves: the fixtures were always
// this small. The repair keeps the fixture — and every expectation built on it —
// and states the policy the check needs instead of letting the process default to
// one. Nothing structural is relaxed: `selection.keep_recent`, `protected_*`,
// `max_context_pressure`, the bound divisors and the tier shares stay exactly as the
// shipped file has them, because those are the rules the checks measure.
//
// Which gate each check needs is a policy question (O2: do the shipped gates suit
// small windows?), so this helper only lowers the gates a check must clear to reach
// the behaviour under test; a check that tests a gate passes its own value.
//
// What these overrides CANNOT buy, and every caller should know: inside the pressure
// band the daemon applies a release floor that is not a setting — `release_floor`
// (`project/src/main.rs:3773`) is `max(1024, 0.002 * limit)` (`PRESSURE_FLOOR_TOKENS`
// at main.rs:118, `PRESSURE_FLOOR_SHARE` at main.rs:128), and `plan_decline`
// (main.rs:3795-3830) refuses any fold that replaces fewer than that many tokens.
// `nudge_growth_tokens`, `min_growth_floor` and `min_pressure_benefit_tokens` are
// therefore inert for a fixture whose whole history is under 1024 tokens: no setting
// can make it fold. The honest lever there is a larger fixture, which is why the
// checks in this bucket enlarge their rows rather than only lowering gates. (Merges
// are exempt: `plan_decline` returns before the floor for `Plan::Rollup`.)
//
// The file is written to its own directory rather than the check's state directory:
// several checks assert what the store does and does not contain, and a policy file
// beside the store would be read as store state.
const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`

const fs = await import("node:fs")
const os = await import("node:os")
const path = await import("node:path")

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "folder-oc2-policy-"))
process.on("exit", () => {
  try {
    fs.rmSync(HOME, { recursive: true, force: true })
  } catch {
    // A check that is already failing should not also fail on cleanup.
  }
})

/** The gates a small fixture has to clear before any move is reachable. */
export const EAGER = {
  nudge_growth_tokens: 1,
  min_growth_floor: 1,
  min_pressure_benefit_tokens: 1,
  tier_nudge_tokens: { t1: 1, t2: 1, t3: 1 },
} as const

export type Overrides = Record<string, unknown>

function merge(overrides: Overrides): string {
  const shipped = JSON.parse(fs.readFileSync(SHIPPED, "utf8"))
  return `${JSON.stringify({ ...shipped, ...EAGER, ...overrides }, null, 2)}\n`
}

/** Write `settings-<name>.json` and return its absolute path.
 *
 * `overrides` is merged over the shipped file one level deep, so
 * `{ selection: { keep_recent: 8 } }` replaces `selection` whole — pass the keys you
 * mean to state. `EAGER` is applied first, so a check can take the eager gates and
 * then name the one gate it is actually about.
 */
export function policyFile(overrides: Overrides = {}, name = "policy"): string {
  const file = path.join(HOME, `settings-${name}.json`)
  fs.writeFileSync(file, merge(overrides))
  return file
}

/** The shipped policy verbatim, named by path.
 *
 * A check that means to run the shipped numbers still names them explicitly: the
 * daemon has no compiled policy to fall back on (O1/N5), and a bare start is refused.
 */
export function shippedFile(name = "shipped"): string {
  const file = path.join(HOME, `settings-${name}.json`)
  fs.copyFileSync(SHIPPED, file)
  return file
}
