#!/usr/bin/env bun
/**
 * Safety: read-only evaluator. Reads SYNTHESIS.md and scoring/long-synthesis.json,
 * writes a JSON report to stdout, and never modifies any file.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

type CheckDef = {
  id: string;
  weight: number;
  patterns: string[];
  flags?: string;
  matchAll?: boolean;
  section?: string;
};

type SynthesisDef = {
  requiredSections: string[];
  minDistinctCitations: number;
  citationRegex: string;
  checks: CheckDef[];
};

function parseArgs(argv: string[]): { input?: string; repo?: string; sheet: string } {
  const out: { input?: string; repo?: string; sheet: string } = {
    sheet: resolve(dirname(import.meta.path), "..", "long-synthesis.json"),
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

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = args.input ?? (args.repo ? resolve(args.repo, "SYNTHESIS.md") : undefined);
  if (!inputPath) {
    console.error("usage: bun eval.ts --input <SYNTHESIS.md> | --repo <dir> [--sheet <long-synthesis.json>]");
    process.exit(2);
  }
  if (!existsSync(inputPath)) {
    console.error(`input does not exist: ${inputPath}`);
    process.exit(2);
  }
  const text = readFileSync(inputPath, "utf8");
  let sheet: { synthesis: SynthesisDef };
  try {
    sheet = JSON.parse(readFileSync(args.sheet, "utf8")) as { synthesis: SynthesisDef };
  } catch (err) {
    console.error(`cannot read sheet ${args.sheet}: ${String(err)}`);
    process.exit(2);
  }
  const def = sheet.synthesis;

  const sectionResults = def.requiredSections.map((name) => {
    const re = new RegExp(`^\\s*#{1,6}\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "im");
    return { name, present: re.test(text) };
  });

  const citations = new Set<string>();
  const citationRegex = new RegExp(def.citationRegex, "g");
  for (const m of text.matchAll(citationRegex)) {
    citations.add(m[0]!.replace(/[.,;:)\]]+$/, ""));
  }
  const citationsPass = citations.size >= def.minDistinctCitations;

  const checkResults = def.checks.map((check) => {
    const scope = check.section ? sectionText(text, check.section) : text;
    if (scope === null) {
      return {
        id: check.id,
        weight: check.weight,
        pass: false,
        detail: `section ## ${check.section} missing`,
      };
    }
    const flags = check.flags ?? "";
    const hits = check.patterns.map((p) => new RegExp(p, flags).test(scope));
    const pass = check.matchAll ? hits.every(Boolean) : hits.some(Boolean);
    return {
      id: check.id,
      weight: check.weight,
      pass,
      detail: pass
        ? "matched"
        : `patterns not satisfied: ${check.patterns
            .map((p, i) => (hits[i] ? null : p))
            .filter(Boolean)
            .join(" | ")}`,
    };
  });

  let totalWeight = 0;
  let passedWeight = 0;
  for (const c of checkResults) {
    totalWeight += c.weight;
    if (c.pass) passedWeight += c.weight;
  }
  const sectionsPass = sectionResults.every((s) => s.present);
  const score = totalWeight > 0 ? passedWeight / totalWeight : 0;
  const pass = sectionsPass && citationsPass && checkResults.every((c) => c.pass);

  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        task: "long-synthesis",
        input: inputPath,
        pass,
        score,
        weightedPassed: passedWeight,
        weightedTotal: totalWeight,
        sections: sectionResults,
        sectionsPass,
        citations: {
          count: citations.size,
          minimum: def.minDistinctCitations,
          pass: citationsPass,
          distinct: [...citations].sort(),
        },
        checks: checkResults,
      },
      null,
      2,
    ),
  );
}

main();
