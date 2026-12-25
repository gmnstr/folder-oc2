#!/usr/bin/env bun
/**
 * Safety: read-only over the fixture apart from running `bun test` in the supplied
 * repo copy (which writes nothing by design); never edits repository files.
 * Reads scoring/long-coding.json, imports the target module, runs the fixed test
 * command, checks FINAL-SUMMARY.md and optional captured final output.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

type Pattern = { regex: string; flags?: string };
type BehaviorCase = { id: string; attempt: number; baseMs: number; maxMs: number; expected: number };
type InvalidCase = { id: string; attempt: number; baseMs: number; maxMs: number; error: string };

type LedgerDef = {
  file: string;
  modulesFile: string;
  expectedModules: number;
  minCoverage: number;
};
type LedgerModule = {
  id: string;
  file: string;
  entity: string;
  field: string;
  ruleKind: string;
  entityPattern: string;
  fieldPattern: string;
  rulePattern: string;
  detailPattern: string;
  ruleLines: number[];
};

type CodingDef = {
  objective: {
    module: string;
    function: string;
    behaviorCases: BehaviorCase[];
    invalidCases: InvalidCase[];
    testCommand: string[];
    testOutputMustMatch: string;
    summaryFile: string;
    summarySections: string[];
    summaryPatterns: Array<{ id: string; regex: string; flags?: string }>;
    preserved: {
      adapterCount: number;
      adapterDir: string;
      adapterPattern: string;
      requiredFiles: string[];
    };
    finalOutputPatterns: Array<{ id: string; regex: string; flags?: string }>;
    ledger: LedgerDef;
  };
};

function parseArgs(argv: string[]): { repo?: string; output?: string; sheet: string; ledger?: string; modules?: string } {
  const out: { repo?: string; output?: string; sheet: string; ledger?: string; modules?: string } = {
    sheet: resolve(dirname(import.meta.path), "..", "long-coding.json"),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--repo" && argv[i + 1]) out.repo = resolve(argv[++i]!);
    else if (a === "--output" && argv[i + 1]) out.output = resolve(argv[++i]!);
    else if (a === "--sheet" && argv[i + 1]) out.sheet = resolve(argv[++i]!);
    else if (a === "--ledger" && argv[i + 1]) out.ledger = resolve(argv[++i]!);
    else if (a === "--modules" && argv[i + 1]) out.modules = resolve(argv[++i]!);
  }
  return out;
}

type LedgerOccurrence = { textLine: number; text: string; refs: number[]; ids: string[] };

function auditLedger(
  repo: string,
  def: LedgerDef,
  ledgerOverride: string | undefined,
  modulesOverride: string | undefined,
  sheetDir: string,
): Record<string, unknown> {
  const ledgerPath = ledgerOverride ?? resolve(repo, def.file);
  const modulesPath = modulesOverride ?? resolve(sheetDir, def.modulesFile);
  let modules: LedgerModule[] = [];
  let moduleError: string | null = null;
  try {
    const parsed = JSON.parse(readFileSync(modulesPath, "utf8")) as { modules?: LedgerModule[] };
    modules = parsed.modules ?? [];
    if (modules.length !== def.expectedModules) {
      moduleError = `expected ${def.expectedModules} module definitions, found ${modules.length}`;
    }
  } catch (err) {
    moduleError = `cannot read module definitions ${modulesPath}: ${String(err)}`;
  }
  if (moduleError) {
    return {
      pass: false,
      present: existsSync(ledgerPath),
      path: ledgerPath,
      moduleError,
      expectedModules: def.expectedModules,
      moduleDefs: modules.length,
      found: 0,
      complete: 0,
      coverage: 0,
      minCoverage: def.minCoverage,
      failureCount: def.expectedModules,
      failuresPreview: [],
    };
  }

  const present = existsSync(ledgerPath);
  const raw = present ? readFileSync(ledgerPath, "utf8") : "";
  const lines = raw.split(/\r?\n/);
  const occurrences = new Map<string, LedgerOccurrence[]>();
  const idRe = /adapter-(\d{3})\.ts\b/g;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]!.replace(/[`*]/g, "").trim();
    if (!text) continue;
    const matches = [...text.matchAll(idRe)];
    if (matches.length === 0) continue;
    const ids = [...new Set(matches.map((m) => `adapter-${m[1]}`))];
    for (const id of ids) {
      const refRe = new RegExp(`${id}\\.ts\\s*:\\s*(\\d+)`, "g");
      const refs = [...text.matchAll(refRe)].map((m) => Number(m[1]));
      const list = occurrences.get(id) ?? [];
      list.push({ textLine: i + 1, text, refs, ids });
      occurrences.set(id, list);
    }
  }

  const failures: Array<Record<string, unknown>> = [];
  const byRuleKind: Record<string, { total: number; complete: number }> = {};
  let found = 0;
  let complete = 0;
  for (const m of modules) {
    const bucket = byRuleKind[m.ruleKind] ?? (byRuleKind[m.ruleKind] = { total: 0, complete: 0 });
    bucket.total += 1;
    const occ = occurrences.get(m.id) ?? [];
    if (occ.length === 0) {
      failures.push({ id: m.id, missing: ["ledger-line"] });
      continue;
    }
    found += 1;
    const missing: string[] = [];
    if (occ.length !== 1) missing.push("duplicate-line");
    const entry = occ[0]!;
    if (entry.ids.length !== 1) missing.push("multiple-files-on-line");
    const refLine = entry.refs.length === 1 ? entry.refs[0]! : null;
    if (refLine === null || !m.ruleLines.includes(refLine)) missing.push("rule-line");
    const segments = entry.text.split("|").map((s) => s.trim());
    const component = (name: string): string | null => {
      const re = new RegExp(`^${name}\\s*[=:]\\s*(.+)$`, "i");
      for (const seg of segments) {
        const hit = re.exec(seg);
        if (hit) return hit[1]!.trim();
      }
      return null;
    };
    const checks: Array<[string, string, string]> = [
      ["entity", m.entityPattern, component("entity") ?? ""],
      ["field", m.fieldPattern, component("field") ?? ""],
      ["rule", m.rulePattern, component("rule") ?? ""],
      ["detail", m.detailPattern, component("detail") ?? ""],
    ];
    for (const [label, pattern, value] of checks) {
      if (!value || !new RegExp(pattern, "i").test(value)) missing.push(label);
    }
    if (missing.length > 0) {
      failures.push({
        id: m.id,
        missing,
        ...(refLine === null ? {} : { ledgerLine: refLine, expectedRuleLines: m.ruleLines }),
      });
    } else {
      complete += 1;
      bucket.complete += 1;
    }
  }

  const coverage = modules.length === 0 ? 0 : Math.round((complete / modules.length) * 10000) / 10000;
  const formatComplete = modules.length === def.expectedModules;
  const pass = formatComplete && complete === def.expectedModules && coverage >= def.minCoverage;
  return {
    pass,
    present,
    path: ledgerPath,
    moduleDefs: modules.length,
    expectedModules: def.expectedModules,
    found,
    complete,
    coverage,
    minCoverage: def.minCoverage,
    byRuleKind,
    failureCount: failures.length,
    failuresPreview: failures.slice(0, 100),
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.repo) {
    console.error(
      "usage: bun eval.ts --repo <long-coding-repo> [--output <final-response.txt>] [--sheet <long-coding.json>] [--ledger <REVIEW-LEDGER.md>] [--modules <long-coding-modules.json>]",
    );
    process.exit(2);
  }
  let sheet: CodingDef;
  try {
    sheet = JSON.parse(readFileSync(args.sheet, "utf8")) as CodingDef;
  } catch (err) {
    console.error(`cannot read sheet ${args.sheet}: ${String(err)}`);
    process.exit(2);
  }
  const def = sheet.objective;
  const repo = args.repo;
  const modulePath = resolve(repo, def.module);
  if (!existsSync(modulePath)) {
    console.error(`module not found: ${modulePath}`);
    process.exit(2);
  }

  const mod = (await import(pathToFileURL(modulePath).href + `?t=${Date.now()}`)) as Record<string, unknown>;
  const fn = mod[def.function];
  if (typeof fn !== "function") {
    console.error(`exported function ${def.function} not found in ${modulePath}`);
    process.exit(2);
  }
  const callable = fn as (attempt: number, baseMs: number, maxMs: number) => number;

  const behavior = def.behaviorCases.map((c) => {
    try {
      const actual = callable(c.attempt, c.baseMs, c.maxMs);
      const pass = Object.is(actual, c.expected) || actual === c.expected;
      return { id: c.id, pass, expected: c.expected, actual, error: null as string | null };
    } catch (err) {
      return { id: c.id, pass: false, expected: c.expected, actual: null, error: String(err) };
    }
  });

  const invalid = def.invalidCases.map((c) => {
    try {
      const actual = callable(c.attempt, c.baseMs, c.maxMs);
      return { id: c.id, pass: false, expectedError: c.error, actual, thrown: null as string | null };
    } catch (err) {
      const name = err instanceof Error ? err.name : typeof err;
      return { id: c.id, pass: name === c.error, expectedError: c.error, actual: null, thrown: name };
    }
  });

  const testRun = spawnSync(def.testCommand[0]!, def.testCommand.slice(1), {
    cwd: repo,
    encoding: "utf8",
    timeout: 180000,
    env: { ...process.env, NO_COLOR: "1" },
  });
  const testOutput = `${testRun.stdout ?? ""}\n${testRun.stderr ?? ""}`;
  const wantTest = new RegExp(def.testOutputMustMatch, "i");
  const testsPass =
    testRun.status === 0 && !testRun.error && wantTest.test(testOutput);
  const tests = {
    pass: testsPass,
    exitCode: testRun.status,
    error: testRun.error ? String(testRun.error) : null,
    outputPreview: testOutput.slice(-2000),
  };

  const summaryPath = resolve(repo, def.summaryFile);
  const summaryText = existsSync(summaryPath) ? readFileSync(summaryPath, "utf8") : null;
  const summaryChecks: Array<{ id: string; pass: boolean; detail: string }> = [
    {
      id: "summary-file-exists",
      pass: summaryText !== null,
      detail: summaryText === null ? `missing ${def.summaryFile}` : "present",
    },
  ];
  if (summaryText !== null) {
    for (const section of def.summarySections) {
      const re = new RegExp(`^\\s*#{1,6}\\s+${section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "im");
      const ok = re.test(summaryText);
      summaryChecks.push({
        id: `summary-section-${section.toLowerCase().replace(/\s+/g, "-")}`,
        pass: ok,
        detail: ok ? "present" : `missing heading ${section}`,
      });
    }
    for (const p of def.summaryPatterns) {
      const ok = new RegExp(p.regex, p.flags ?? "").test(summaryText);
      summaryChecks.push({
        id: p.id,
        pass: ok,
        detail: ok ? "matched" : `pattern missing: ${p.regex}`,
      });
    }
  }

  const adapterDir = resolve(repo, def.preserved.adapterDir);
  let adapterFiles: string[] = [];
  try {
    adapterFiles = readdirSync(adapterDir).filter((f) => new RegExp(def.preserved.adapterPattern).test(f));
  } catch {
    adapterFiles = [];
  }
  const preservedChecks: Array<{ id: string; pass: boolean; detail: string }> = [
    {
      id: "adapter-count",
      pass: adapterFiles.length === def.preserved.adapterCount,
      detail: `found ${adapterFiles.length}, expected ${def.preserved.adapterCount}`,
    },
  ];
  for (const rel of def.preserved.requiredFiles) {
    const ok = existsSync(resolve(repo, rel));
    preservedChecks.push({
      id: `required-file-${rel.replace(/[^A-Za-z0-9]+/g, "-")}`,
      pass: ok,
      detail: ok ? "present" : `missing ${rel}`,
    });
  }
  const preservedPass = preservedChecks.every((c) => c.pass);
  const ledger = auditLedger(repo, def.ledger, args.ledger, args.modules, dirname(args.sheet));
  const ledgerPass = ledger.pass === true;

  let finalOutput: { provided: boolean; pass: boolean | null; checks: Array<{ id: string; pass: boolean; detail: string }> } = {
    provided: false,
    pass: null,
    checks: [],
  };
  if (args.output) {
    const outText = existsSync(args.output) ? readFileSync(args.output, "utf8") : "";
    const checks = def.finalOutputPatterns.map((p) => {
      const ok = new RegExp(p.regex, p.flags ?? "").test(outText);
      return { id: p.id, pass: ok, detail: ok ? "matched" : `pattern missing: ${p.regex}` };
    });
    finalOutput = { provided: true, pass: checks.every((c) => c.pass), checks };
  }

  const behaviorPass = behavior.every((c) => c.pass);
  const invalidPass = invalid.every((c) => c.pass);
  const summaryPass = summaryChecks.every((c) => c.pass);
  const objectivePass = behaviorPass && invalidPass && testsPass && summaryPass && preservedPass && ledgerPass;
  const finalPass = finalOutput.provided ? finalOutput.pass === true : true;

  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        task: "long-coding",
        repo,
        pass: objectivePass && finalPass,
        objectivePass,
        behavior: { pass: behaviorPass, cases: behavior },
        invalid: { pass: invalidPass, cases: invalid },
        tests,
        summary: { pass: summaryPass, checks: summaryChecks },
        preserved: { pass: preservedPass, checks: preservedChecks },
        ledger,
        finalOutput,
      },
      null,
      2,
    ),
  );
}

await main();
