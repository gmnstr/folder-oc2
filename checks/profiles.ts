// Named policy profiles for `folder-oc2d` and the shim.
//
// Run: bun checks/profiles.ts   (after `cargo build` in project/)
//
// Four promises are checked here.
//
//   - Both shipped profiles load in both loaders, and the two loaders agree on every
//     fold field: the plugin's parse and the daemon's `--print-settings` answer are
//     compared value by value, shares as exact pairs.
//   - The two documents state exactly the same keys, so a profile cannot quietly
//     carry a bound the other one does not name.
//   - An unknown profile name is refused, and the refusal names the profiles that do
//     exist, so a typo cannot fall back to a different policy.
//   - The baseline fold numbers of the default profile are pinned: a change to them
//     is a change to the policy and must show up here.

import { readFileSync } from "node:fs"
import { isAbsolute } from "node:path"
import { DEFAULT_PROFILE, PROFILES, profileFile, readSettings } from "../plugin/settings"

import { DAEMON, gateDaemonBinary } from "./daemon-args.ts"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/** The exact pair the daemon prints for a share, from the decimal the file wrote:
 * integer arithmetic only, so 0.1 is 1/10 and never a nearby double. */
function rational(value: number): { numerator: number; denominator: number } {
  const [whole, fraction = ""] = String(value).split(".")
  const digits = BigInt(`${whole}${fraction}`)
  const denominator = 10n ** BigInt(fraction.length)
  const reduce = (a: bigint, b: bigint): bigint => (b === 0n ? a : reduce(b, a % b))
  const divisor = reduce(digits, denominator)
  return { numerator: Number(digits / divisor), denominator: Number(denominator / divisor) }
}

/** The daemon's diagnostic print for one settings file. A daemon that cannot run is
 * reported as a refusal with its reason, not as a crash of this check. */
async function printPolicy(path: string): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    gateDaemonBinary()
    const proc = Bun.spawn([DAEMON, "--settings", path, "--print-settings"], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout as ReadableStream<Uint8Array>).text(),
      new Response(proc.stderr as ReadableStream<Uint8Array>).text(),
    ])
    return { code: await proc.exited, stdout, stderr }
  } catch (error) {
    return { code: -1, stdout: "", stderr: error instanceof Error ? error.message : String(error) }
  }
}

const names = Object.keys(PROFILES)

// 1. The profiles are the ones this check knows, and the default is default.
check("the shipped profiles are pressure and default", names.includes("pressure") && names.includes("default"), names.join(", "))
check("the default profile is default", DEFAULT_PROFILE === "default", DEFAULT_PROFILE)
check("profileFile() with no name is the default profile", profileFile() === profileFile(DEFAULT_PROFILE))
for (const name of names) {
  check(`${name} resolves to an absolute path`, isAbsolute(profileFile(name)), profileFile(name))
}

// 2. The two documents state exactly the same keys.
const keysOf = (name: string) =>
  Object.keys(JSON.parse(readFileSync(profileFile(name), "utf8")) as Record<string, unknown>)
    .sort()
    .join(" ")
const reference = keysOf("default")
for (const name of names) {
  check(`${name} states exactly the same keys as default`, keysOf(name) === reference)
}

// 3. Each profile loads in both loaders, and they agree on every fold field.
for (const name of names) {
  const path = profileFile(name)
  let ts: Awaited<ReturnType<typeof readSettings>> | null = null
  try {
    ts = await readSettings(path)
    check(`${name} loads in the plugin loader`, true)
  } catch (error) {
    check(`${name} loads in the plugin loader`, false, error instanceof Error ? error.message : String(error))
  }

  const daemon = await printPolicy(path)
  check(`${name} loads in the daemon`, daemon.code === 0, daemon.code === 0 ? "" : daemon.stderr.trim())
  if (ts === null || daemon.code !== 0) continue

  const limits = JSON.parse(daemon.stdout).limits
  const pairs: Array<[string, unknown, unknown]> = [
    ["detached_folds", ts.detached_folds, limits.detached_folds],
    ["fold_range_tokens", ts.fold_range_tokens, limits.fold_range_tokens],
    ["fold_keep_tail_tokens", ts.fold_keep_tail_tokens, limits.fold_keep_tail_tokens],
    ["fold_tail_down", ts.fold_tail_down, limits.fold_tail_down],
    ["fold_target_tokens", ts.fold_target_tokens, limits.fold_target_tokens],
    ["fold_output_floor_tokens", ts.fold_output_floor_tokens, limits.fold_output_floor_tokens],
    ["settle_wait", ts.settle_wait, limits.settle_wait],
    ["settle_wait_step_tokens", ts.settle_wait_step_tokens, limits.settle_wait_step_tokens],
    ["tier_mass_share", rational(ts.tier_mass_share), limits.tier_mass_share],
  ]
  // Object keys are sorted before comparing: the daemon prints a pair as
  // denominator-first, and the order of a JSON object is not a value.
  const canon = (value: unknown): string =>
    JSON.stringify(value, (_key, item) =>
      item !== null && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
        : item,
    )
  for (const [key, want, got] of pairs) {
    const same = canon(want) === canon(got)
    check(`${name}: ${key} is read the same by both loaders`, same, same ? "" : `plugin ${JSON.stringify(want)} daemon ${JSON.stringify(got)}`)
  }
}

// 4. The default profile pins the baseline fold numbers.
const def = await readSettings(profileFile("default"))
check("default turns detached folds on", def.detached_folds === 1)
check("default pins the range trigger at 45000", def.fold_range_tokens === 45_000, String(def.fold_range_tokens))
check("default pins the kept tail at 8000", def.fold_keep_tail_tokens === 8_000, String(def.fold_keep_tail_tokens))
check("default does not round the kept tail down to steps", def.fold_tail_down === 0)
check("default does not settle a large arriving step", def.settle_wait === 0 && def.settle_wait_step_tokens === 12_000, `${def.settle_wait}/${def.settle_wait_step_tokens}`)
check("default pins the writing target at 2000", def.fold_target_tokens === 2_000, String(def.fold_target_tokens))
check("default pins the output floor at 12000", def.fold_output_floor_tokens === 12_000, String(def.fold_output_floor_tokens))
check("default allows a summary of at least 4000 tokens", def.summary_max_tokens >= 4_000, String(def.summary_max_tokens))

const pressure = await readSettings(profileFile("pressure"))
check(
  "pressure keeps today's behaviour with every new trigger off",
  pressure.detached_folds === 0 && pressure.fold_range_tokens === 0 && pressure.fold_keep_tail_tokens === 0 && pressure.fold_tail_down === 0 && pressure.settle_wait === 0 && pressure.fold_target_tokens === 0 && pressure.tier_mass_share === 0,
)

// 5. An unknown name is refused, and the refusal lists the names that exist.
let refusal = ""
try {
  profileFile("no-such-profile")
} catch (error) {
  refusal = error instanceof Error ? error.message : String(error)
}
check("an unknown profile name is refused", refusal !== "", refusal)
check("the refusal lists the known profile names", names.every((name) => refusal.includes(name)), refusal)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
