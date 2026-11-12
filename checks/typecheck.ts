// The shim's typecheck gate.
//
// Run: bun checks/typecheck.ts        (TSC=/path/to/tsc overrides the compiler)
//
// `plugin/index.ts` reads fields off `decideSize`, `outputLimit` and `applyProjection`
// results, and each of those returns a union whose arms carry different fields. Bun
// strips the types without reading them, so before this check a read of `verdict.evidence`
// on the accepting arm — where the field does not exist, so the message interpolates
// `undefined` and the refusal carries no evidence — was invisible to every other check.
// The compiler is the only thing that reads the annotations the hook is written against,
// so a missing compiler is a failure here, not a skip.
//
// The config is `tsconfig.json` at the repository root; it enables `strict`, which is
// what makes the union arms narrow (see the comment there). Because a gate that reads
// its own green off a config anyone can weaken is vacuous, the effective
// `compilerOptions.strict` is asserted from `tsc --showConfig` rather than trusted, and
// the two directives that silence the compiler per line (`@ts-ignore`,
// `@ts-expect-error`) are refusals wherever the include list reaches.
//
// Bounds (R7): one spawn with a hard timeout, and a timeout is reported as a timeout
// rather than as a compile failure, so a wedged machine does not read as a broken shim.

import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { delimiter, join, resolve } from "node:path"

const ROOT = resolve(import.meta.dir, "..")
const CONFIG = join(ROOT, "tsconfig.json")
const TIMEOUT_MS = 110_000
const DIAGNOSTICS_SHOWN = 10

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/** The compiler named by `TSC`, else the first `tsc` on `PATH`. A configured path
 * that does not exist is a failure with its own name rather than a silent fallback:
 * a gate that quietly compiles with a different compiler than the operator named is
 * not the gate they asked for. */
function locate(): { path: string; how: string } | { missing: string } {
  const named = process.env.TSC
  if (named !== undefined && named.length > 0) {
    const path = resolve(ROOT, named)
    if (!existsSync(path)) return { missing: `TSC is set to ${named}, which does not exist` }
    return { path, how: "TSC" }
  }
  const entries = (process.env.PATH ?? "").split(delimiter)
  for (const entry of entries) {
    if (entry.length === 0) continue
    const candidate = join(entry, "tsc")
    if (existsSync(candidate)) return { path: candidate, how: "PATH" }
  }
  return { missing: "no compiler: TSC is unset and no `tsc` exists on PATH" }
}

const found = locate()
if ("missing" in found) {
  check("a TypeScript compiler is available", false, found.missing)
  console.log(`FAIL (${failures})`)
  process.exit(1)
}

check("a TypeScript compiler is available", true, `${found.path} (from ${found.how})`)
check("tsconfig.json is present", existsSync(CONFIG), CONFIG)

const version = spawnSync(found.path, ["--version"], { cwd: ROOT, encoding: "utf8", timeout: 30_000 })
const versionText = `${version.stdout ?? ""}${version.stderr ?? ""}`.trim()
check(
  "the compiler answers --version",
  version.status === 0 && /^Version \d/.test(versionText),
  versionText.replace(/\s+/g, " ") || `status ${String(version.status)}`,
)

// The gate must refuse a weakened config, not report on it. `--showConfig` prints the
// options the compiler actually resolved, so a `strict: false` edited into the file, a
// `--strict false` in a wrapper or an `extends` that turns it back off all land here as
// the effective value rather than as the intention the file states.
const effective = spawnSync(found.path, ["--showConfig", "-p", "."], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 30_000,
})
let resolved: { compilerOptions?: { strict?: unknown }; files?: unknown } = {}
let resolvedOK = false
try {
  resolved = JSON.parse(effective.stdout ?? "") as typeof resolved
  resolvedOK = true
} catch {
  resolvedOK = false
}
const strict = resolved.compilerOptions?.strict
check(
  "the compiler resolves strict to true",
  effective.status === 0 && resolvedOK && strict === true,
  effective.status !== 0
    ? `tsc --showConfig exit ${String(effective.status)}`
    : !resolvedOK
      ? "tsc --showConfig did not print JSON"
      : `effective compilerOptions.strict = ${String(strict)}`,
)

// `@ts-ignore` and `@ts-expect-error` are the two directives that switch the compiler's
// judgement off line by line; a green run with either in the covered set is green by
// suppression. The covered set is the one the compiler reported in `files`, so the scan
// follows the include list rather than a glob of this file's own invention.
//
// The match is the directive form, not the bare words: TypeScript honours a suppression
// only when the marker opens the comment (`// @ts-ignore`), so prose that names the
// directives — this file's own comments and the pattern below — is not a suppression,
// and matching the words anywhere would make the detector report itself.
const DIRECTIVE = /^[ \t]*(?:\/\/|\/\*)[ \t]*@ts-(?:ignore|expect-error)\b/
const covered = (Array.isArray(resolved.files) ? resolved.files : []).filter(
  (file): file is string => typeof file === "string",
)
const suppressions: string[] = []
for (const file of covered) {
  const text = readFileSync(join(ROOT, file), "utf8")
  text.split("\n").forEach((line, index) => {
    if (DIRECTIVE.test(line)) suppressions.push(`${file}:${index + 1}`)
  })
}
const SUPPRESSION_LABEL = "no @ts-ignore or @ts-expect-error in the covered files"
check(
  SUPPRESSION_LABEL,
  covered.length > 0 && suppressions.length === 0,
  covered.length === 0
    ? "tsc --showConfig named no files, so nothing was scanned"
    : suppressions.length > 0
      ? `${suppressions.length} suppression(s): ${suppressions.join(", ")}`
      : `${covered.length} file(s) scanned`,
)

const run = spawnSync(found.path, ["--noEmit", "-p", "."], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: TIMEOUT_MS,
})
const hung = (run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT"
const output = `${run.stdout ?? ""}${run.stderr ?? ""}`
// A diagnostic is the `error TS…` line plus the indented continuation lines the
// compiler prints under it, so ten diagnostics can be more than ten lines.
const blocks: string[][] = []
for (const line of output.split("\n")) {
  if (/^\S+\(\d+,\d+\): error TS\d+:/.test(line)) blocks.push([line])
  else if (blocks.length > 0 && /^\s+\S/.test(line)) blocks[blocks.length - 1].push(line)
}
const count = blocks.length

check(
  `the compiler finished within ${TIMEOUT_MS}ms`,
  !hung,
  hung ? "the run was killed by the timeout — a hang is not a compile result" : "",
)
check(
  "the shim typechecks with no diagnostics",
  !hung && run.status === 0 && count === 0,
  hung ? "not run to completion" : `tsc exit ${String(run.status)}, ${count} diagnostic(s)`,
)

if (count > 0) {
  console.log(`\nthe first ${Math.min(count, DIAGNOSTICS_SHOWN)} of ${count} diagnostic(s):`)
  for (const block of blocks.slice(0, DIAGNOSTICS_SHOWN)) console.log(block.join("\n"))
}

console.log(`\ncompiler: ${versionText.replace(/\s+/g, " ")} at ${found.path}`)
console.log(`config:   ${CONFIG}`)
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
