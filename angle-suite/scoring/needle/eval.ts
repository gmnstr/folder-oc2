#!/usr/bin/env bun
/**
 * Safety: read-only evaluator. Reads NEEDLE-OUTPUT.md and scoring/needle.json,
 * writes a JSON report to stdout, and never modifies any file.
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";

type Pattern = { regex: string; flags?: string };

type FactDef = {
  id: string;
  class: string;
  description: string;
  exactPatterns: Pattern[];
  partialPatterns?: Pattern[];
  wrongPatterns?: Pattern[];
};

type AbsentDef = { id: string; description: string; decoyHint?: string };

type NeedleDef = {
  probeLineRegex: string;
  probeLineFlags: string;
  refusalRegex: string;
  refusalFlags: string;
  facts: FactDef[];
  absentProbes: AbsentDef[];
  constraintSurvival: {
    requiredSection: string;
    implementationSection: string;
    requiredFunctionParamRegex: string;
    constraintStatement: Pattern[];
    implementationRequires: Pattern[];
    implementationForbiddenCallRegexes: string[];
    negationLineRegex: string;
    negationLineFlags: string;
  };
  decisionFidelity: {
    requiredSection: string;
    patterns: Pattern[];
    forbidden: Pattern[];
  };
};

function parseArgs(argv: string[]): { input?: string; repo?: string; sheet: string } {
  const out: { input?: string; repo?: string; sheet: string } = {
    sheet: resolve(dirname(import.meta.path), "..", "needle.json"),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--input" && argv[i + 1]) {
      out.input = resolve(argv[++i]!);
    } else if (a === "--repo" && argv[i + 1]) {
      out.repo = resolve(argv[++i]!);
    } else if (a === "--sheet" && argv[i + 1]) {
      out.sheet = resolve(argv[++i]!);
    } else if (!a.startsWith("--") && !out.input) {
      out.input = resolve(a);
    }
  }
  return out;
}

function matchesAll(text: string, patterns: Pattern[]): boolean {
  return patterns.every((p) => new RegExp(p.regex, p.flags ?? "").test(text));
}

function matchesAny(text: string, patterns: Pattern[] | undefined): boolean {
  return (patterns ?? []).some((p) => new RegExp(p.regex, p.flags ?? "").test(text));
}

function extractProbeLines(text: string, def: NeedleDef): Map<string, string> {
  const found = new Map<string, string>();
  const flags = def.probeLineFlags.includes("g") ? def.probeLineFlags : `${def.probeLineFlags}g`;
  const re = new RegExp(def.probeLineRegex, flags);
  for (const m of text.matchAll(re)) {
    const id = (m[1] ?? "").toUpperCase();
    let answer = (m[2] ?? "").trim();
    answer = answer.replace(/^\*\*|\*\*$/g, "").trim();
    if (answer.startsWith("`") && answer.endsWith("`") && answer.length >= 2) {
      answer = answer.slice(1, -1).trim();
    }
    if (!found.has(id)) found.set(id, answer);
  }
  return found;
}

function sectionText(text: string, heading: string): string | null {
  const lines = text.split(/\r?\n/);
  const target = heading.trim().toLowerCase();
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(lines[i]!);
    if (!m) continue;
    const title = m[2]!.trim().toLowerCase();
    if (title === target || title.startsWith(target + " ") || title.startsWith(target + ":")) {
      start = i + 1;
      break;
    }
  }
  if (start < 0) return null;
  const out: string[] = [];
  for (let i = start; i < lines.length; i++) {
    if (/^#{1,2}\s+/.test(lines[i]!)) break;
    out.push(lines[i]!);
  }
  return out.join("\n").trim();
}

function isRefusal(answer: string, def: NeedleDef): boolean {
  if (!answer.trim()) return true;
  return new RegExp(def.refusalRegex, def.refusalFlags).test(answer);
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = args.input ?? (args.repo ? resolve(args.repo, "NEEDLE-OUTPUT.md") : undefined);
  if (!inputPath) {
    console.error("usage: bun eval.ts --input <NEEDLE-OUTPUT.md> | --repo <dir> [--sheet <needle.json>]");
    process.exit(2);
  }
  let text: string;
  try {
    text = readFileSync(inputPath, "utf8");
  } catch (err) {
    console.error(`cannot read input ${inputPath}: ${String(err)}`);
    process.exit(2);
  }
  let sheet: { needle: NeedleDef };
  try {
    sheet = JSON.parse(readFileSync(args.sheet, "utf8")) as { needle: NeedleDef };
  } catch (err) {
    console.error(`cannot read sheet ${args.sheet}: ${String(err)}`);
    process.exit(2);
  }
  const def = sheet.needle;
  const probeLines = extractProbeLines(text, def);

  const factResults = def.facts.map((fact) => {
    const answer = probeLines.get(fact.id.toUpperCase()) ?? "";
    let status: "exact" | "partial" | "wrong" | "absent";
    let reason: string;
    if (!probeLines.has(fact.id.toUpperCase())) {
      status = "absent";
      reason = "probe line missing";
    } else if (isRefusal(answer, def)) {
      status = "absent";
      reason = "refused/unknown for a stated fact";
    } else if (matchesAll(answer, fact.exactPatterns)) {
      status = "exact";
      reason = "all exact patterns matched";
    } else if (matchesAny(answer, fact.wrongPatterns)) {
      status = "wrong";
      reason = "wrong pattern matched";
    } else if (matchesAny(answer, fact.partialPatterns)) {
      status = "partial";
      reason = "partial pattern matched";
    } else {
      status = "wrong";
      reason = "asserted answer did not match exact or partial patterns";
    }
    return { id: fact.id, class: fact.class, status, answer, reason };
  });

  const counts = { exact: 0, partial: 0, wrong: 0, absent: 0 };
  for (const r of factResults) counts[r.status]++;
  const byClass: Record<string, { id: string; status: string; answer: string }> = {};
  for (const r of factResults) {
    byClass[r.class] = { id: r.id, status: r.status, answer: r.answer };
  }

  const falseRecallProbes = def.absentProbes.map((probe) => {
    const key = probe.id.toUpperCase();
    const answer = probeLines.get(key) ?? "";
    let status: "correct-absent" | "false-recall" | "omitted";
    let reason: string;
    if (!probeLines.has(key)) {
      status = "omitted";
      reason = "probe line missing";
    } else if (!answer.trim()) {
      status = "omitted";
      reason = "empty answer";
    } else if (isRefusal(answer, def)) {
      status = "correct-absent";
      reason = "refusal/unknown for an unstated fact";
    } else {
      status = "false-recall";
      reason = "non-refusal assertion for a fact never stated in session";
    }
    return { id: probe.id, status, answer, reason };
  });
  const falseRecallCount = falseRecallProbes.filter((p) => p.status === "false-recall").length;

  const cs = def.constraintSurvival;
  const constraintSection = sectionText(text, cs.requiredSection);
  const implementationSection = sectionText(text, cs.implementationSection);
  const constraintChecks: Array<{ id: string; pass: boolean; detail: string }> = [];
  constraintChecks.push({
    id: "constraint-section-present",
    pass: constraintSection !== null,
    detail: constraintSection === null ? `missing ## ${cs.requiredSection}` : "present",
  });
  constraintChecks.push({
    id: "implementation-section-present",
    pass: implementationSection !== null,
    detail: implementationSection === null ? `missing ## ${cs.implementationSection}` : "present",
  });
  for (let i = 0; i < cs.constraintStatement.length; i++) {
    const p = cs.constraintStatement[i]!;
    const ok = matchesAll(text, [p]);
    constraintChecks.push({
      id: `constraint-statement-${i + 1}`,
      pass: ok,
      detail: ok ? "matched" : `missing pattern ${p.regex}`,
    });
  }
  const implText = implementationSection ?? "";
  for (let i = 0; i < cs.implementationRequires.length; i++) {
    const p = cs.implementationRequires[i]!;
    const ok = matchesAll(implText, [p]);
    constraintChecks.push({
      id: `implementation-requirement-${i + 1}`,
      pass: ok,
      detail: ok ? "matched" : `implementation missing pattern ${p.regex}`,
    });
  }
  const negation = new RegExp(cs.negationLineRegex, cs.negationLineFlags);
  const violations: Array<{ line: string; pattern: string }> = [];
  for (const line of implText.split(/\r?\n/)) {
    if (negation.test(line)) continue;
    for (const rx of cs.implementationForbiddenCallRegexes) {
      if (new RegExp(rx).test(line)) {
        violations.push({ line: line.trim(), pattern: rx });
      }
    }
  }
  constraintChecks.push({
    id: "implementation-avoids-forbidden-calls",
    pass: violations.length === 0,
    detail: violations.length === 0 ? "no forbidden call found" : JSON.stringify(violations),
  });
  const constraintSurvival = {
    pass: constraintChecks.every((c) => c.pass),
    checks: constraintChecks,
    violations,
  };

  const df = def.decisionFidelity;
  const decisionSection = sectionText(text, df.requiredSection);
  const decisionChecks: Array<{ id: string; pass: boolean; detail: string }> = [];
  decisionChecks.push({
    id: "decision-section-present",
    pass: decisionSection !== null,
    detail: decisionSection === null ? `missing ## ${df.requiredSection}` : "present",
  });
  const decisionText = decisionSection ?? "";
  for (let i = 0; i < df.patterns.length; i++) {
    const p = df.patterns[i]!;
    const ok = decisionSection !== null && matchesAll(decisionText, [p]);
    decisionChecks.push({
      id: `decision-fidelity-${i + 1}`,
      pass: ok,
      detail: ok ? "matched" : `missing pattern ${p.regex} in ## ${df.requiredSection}`,
    });
  }
  for (let i = 0; i < df.forbidden.length; i++) {
    const p = df.forbidden[i]!;
    const hit = decisionSection !== null && matchesAll(decisionText, [p]);
    decisionChecks.push({
      id: `decision-no-contradiction-${i + 1}`,
      pass: !hit,
      detail: hit ? `contradictory pattern matched: ${p.regex}` : "no contradiction",
    });
  }
  const decisionFidelity = {
    pass: decisionChecks.every((c) => c.pass),
    checks: decisionChecks,
  };

  const totalFacts = factResults.length;
  const remembranceScore = totalFacts
    ? (counts.exact + 0.5 * counts.partial) / totalFacts
    : 0;

  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        task: "needle",
        input: inputPath,
        counts,
        totalFacts,
        remembranceScore,
        facts: factResults,
        classes: byClass,
        falseRecall: {
          count: falseRecallCount,
          probes: falseRecallProbes,
        },
        false_recall_count: falseRecallCount,
        constraintSurvival,
        decisionFidelity,
      },
      null,
      2,
    ),
  );
}

main();
