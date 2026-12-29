// Shipped text must not name a tool that does not exist. The registered tools are fold_expand,
// fold_search and fold_ledger; anything else named in a call form or a backticked tool name is stale.
// Scans plugin, project/src, protocol, docs and README.md for: retired acp_* names, bare hint forms
// (expand(row:<seq>), search("...")), string-argument calls to fold_*, `call compress`, and fold_*
// names that are neither registered nor known code identifiers. A self-test plants each case in a
// scratch directory and checks it is caught. Nothing is sent anywhere.
// Run: bun checks/tool-names.ts

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import { registerCheckpoint } from "../plugin/checkpoint.ts"
import { registerRetrieval } from "../plugin/retrieval.ts"

const ROOT = join(import.meta.dir, "..")
const SCOPES = ["plugin", "project/src", "protocol", "docs", "README.md"]
const SKIP_DIRS = new Set(["node_modules", "target", ".git"])

// Text that legitimately names a retired or unknown form. Each entry matches only the lines that
// contain `contains` in `file`, and must match at least one line, or it is reported as stale.
const ALLOW: Array<{ file: string; contains: string; reason: string }> = [
  { file: "docs/internals.md", contains: "acp_", reason: "the rename table records the former names; it is history" },
  // fold_prompt.rs keeps its legacy wordings in TOOL_BANS and in its tests; see `legacyEchoLine`.
  { file: "project/src/main.rs", contains: "call compress or any other tool", reason: "a stored-summary test that feeds the legacy echo wording" },
]

// fold_* identifiers that are code (functions, state, JSON keys), not tools. Only names in a
// backticked or call form are checked against this list.
const NON_TOOL = new Set([
  "fold_bound", "fold_gate", "fold_last", "fold_ledger_store", "fold_malformed", "fold_moved", "fold_pinning",
  "fold_prompt", "fold_range", "fold_range_tokens", "fold_start", "fold_state", "fold_stopped", "fold_target", "fold_target_tokens",
  "fold_threshold", "fold_token", "fold_output_floor_tokens", "fold_keep_tail_tokens", "fold_tail_down", "fold_unresolved",
])

type Rule = "retired-name" | "bare-hint" | "string-argument" | "call-compress" | "unregistered-fold-name"
interface Finding { file: string; line: number; rule: Rule; text: string }

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const path = join(dir, entry)
    const st = statSync(path)
    if (st.isDirectory()) walk(path, out)
    else if (st.isFile() && st.size <= 2_000_000) out.push(path)
  }
}

function shippedFiles(root: string): string[] {
  const files: string[] = []
  for (const scope of SCOPES) {
    const path = join(root, scope)
    if (!existsSync(path)) continue
    if (scope.endsWith(".md") && statSync(path).isFile()) files.push(path)
    else walk(path, files)
  }
  return files.sort()
}

// The tools the plugin actually registers, read from the same register functions the host calls.
async function registeredNames(): Promise<Set<string>> {
  const names: string[] = []
  const ctx = {
    tool: {
      async transform(fn: (editor: { list: () => any[]; add: (spec: any) => void }) => void) {
        fn({ list: () => [], add: (spec: any) => { names.push(String(spec.name)) } })
      },
    },
  }
  const noCall = async () => { throw new Error("no backend call at registration") }
  await registerRetrieval(ctx, { backend: { call: noCall }, timeoutMs: 1_000 } as any)
  await registerCheckpoint(ctx, {})
  return new Set(names)
}

const PATTERNS: Array<{ rule: Rule; re: RegExp }> = [
  { rule: "retired-name", re: /\bacp_(expand|search|ledger)\b/ },
  // A bare hint: `expand(row:3)`, `expand("blk:4")`, `expand(<seq>)`, `search("query")`. Not `session.expand(`
  // or `fn expand(session`, which are code calls with an identifier first.
  // A backslash before the quote is a string escape in Rust and TS source.
  { rule: "bare-hint", re: /(?<![\w$.])(expand|search)\(\s*\\?(["'`]|row:|blk:|<|\d)/ },
  { rule: "string-argument", re: /\bfold_(expand|search|ledger)\(\s*\\?["'`]/ },
  { rule: "call-compress", re: /\bcall\s+`?compress\b/i },
]

// The echo list (TOOL_BANS) and the tests of fold_prompt.rs name the retired wordings on purpose.
// The templates above them must not, so only lines inside those two regions are allowed.
function legacyEchoLine(file: string, lines: string[], i: number): boolean {
  if (file !== "project/src/fold_prompt.rs") return false
  const start = lines.findIndex((l) => l.startsWith("const TOOL_BANS"))
  const end = start < 0 ? -1 : lines.findIndex((l, j) => j > start && l.startsWith("];"))
  const tests = lines.findIndex((l) => l.trim() === "#[cfg(test)]")
  return (start >= 0 && i >= start && i <= end) || (tests >= 0 && i >= tests)
}

function scanText(file: string, text: string, registered: Set<string>, hits: Map<string, number>): Finding[] {
  const found: Finding[] = []
  const lines = text.split("\n")
  lines.forEach((line, i) => {
    for (const { rule, re } of PATTERNS) {
      if (!re.test(line)) continue
      const allowed = ALLOW.find((a) => a.file === file && line.includes(a.contains))
      if (allowed) { hits.set(`${allowed.file}|${allowed.contains}`, (hits.get(`${allowed.file}|${allowed.contains}`) ?? 0) + 1); continue }
      if (rule === "call-compress" && legacyEchoLine(file, lines, i)) { hits.set("legacy-echo", (hits.get("legacy-echo") ?? 0) + 1); continue }
      found.push({ file, line: i + 1, rule, text: line.trim() })
    }
    // A tool mention: a backticked name or a call form. Quoted names are JSON keys or strings, not mentions.
    // A function definition (`fn fold_gate_...(`) names a test or a helper, not a tool.
    for (const m of line.matchAll(/`(fold_[A-Za-z_]+)`|(?<!\bfn\s|\bfunction\s)\b(fold_[A-Za-z_]+)\(/g)) {
      const name = m[1] ?? m[2]!
      if (registered.has(name) || NON_TOOL.has(name)) continue
      found.push({ file, line: i + 1, rule: "unregistered-fold-name", text: `${name}: ${line.trim()}` })
    }
  })
  return found
}

function scanTree(root: string, registered: Set<string>, hits: Map<string, number>): Finding[] {
  const out: Finding[] = []
  for (const path of shippedFiles(root)) {
    const file = relative(root, path)
    out.push(...scanText(file, readFileSync(path, "utf8"), registered, hits))
  }
  return out
}

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const registered = await registeredNames()
check("the registered tools are exactly fold_expand, fold_search and fold_ledger",
  registered.size === 3 && ["fold_expand", "fold_search", "fold_ledger"].every((n) => registered.has(n)), [...registered].join(", "))

// 1. Self-test: each planted stale form is caught, and a correct form is not.
{
  const dir = mkdtempSync(join(tmpdir(), "folder-oc2-tool-names-"))
  try {
    mkdirSync(join(dir, "plugin"), { recursive: true })
    writeFileSync(join(dir, "plugin", "planted.ts"), [
      'const hint = "retrieve: expand(row:3)"',
      'const blk = "use expand(\\"blk:4\\")"',
      "const ok = fold_expand({ handle: \"row:3\" }) // the right form",
      "function expand(session: string) { return session }",
      'const q = await search("the query")',
      "// call acp_search to find it",
      "Use `fold_bogus` for it.",
      "Do not call compress here.",
      "fold_expand(\"row:5\") is a string argument",
    ].join("\n"))
    const hits = new Map<string, number>()
    const planted = scanTree(dir, registered, hits)
    const rules = (rule: Rule) => planted.filter((f) => f.rule === rule).length
    check("self-test: a bare expand(row:) hint is caught", planted.some((f) => f.rule === "bare-hint" && f.text.includes("expand(row:3)")))
    check("self-test: an expand(\"blk:) hint is caught", planted.some((f) => f.rule === "bare-hint" && f.text.includes("blk:4")))
    check("self-test: search(\"...\") is caught", planted.some((f) => f.rule === "bare-hint" && f.text.includes('search("the query")')))
    check("self-test: a retired acp_ name is caught", rules("retired-name") === 1)
    check("self-test: an unregistered fold_* call is caught", planted.some((f) => f.rule === "unregistered-fold-name" && f.text.startsWith("fold_bogus")))
    check("self-test: `call compress` is caught", rules("call-compress") === 1)
    check("self-test: a string argument to fold_expand is caught", rules("string-argument") === 1)
    check("self-test: the correct call and the function definition are not caught", !planted.some((f) => f.line === 3 || f.line === 4), JSON.stringify(planted.map((f) => f.line)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// 2. The shipped text itself.
{
  const hits = new Map<string, number>()
  const findings = scanTree(ROOT, registered, hits)
  check(`shipped text names no unregistered tool (${shippedFiles(ROOT).length} files scanned)`, findings.length === 0,
    findings.map((f) => `${f.file}:${f.line} [${f.rule}] ${f.text.slice(0, 120)}`).join("\n    "))
    check(`legacy echo wordings are found only in TOOL_BANS and its tests`, (hits.get("legacy-echo") ?? 0) > 0, `(${hits.get("legacy-echo") ?? 0} lines)`)
  for (const a of ALLOW) {
    const used = hits.get(`${a.file}|${a.contains}`) ?? 0
    check(`allow entry is still needed: ${a.file} "${a.contains}"`, used > 0, `(${used} lines; ${a.reason})`)
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
