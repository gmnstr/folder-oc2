// Safety: pure deterministic text scoring; no I/O, no network, no secrets.
// Used for remembrance, false-recall and manual/deterministic quality checks.

import type { FactDef, ProbeDef, QualityItem, ScoringSheet } from "./types"
import type { NeedleFactResult, NeedleProbeResult } from "./types"

function norm(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
}

function includesPattern(textNorm: string, pattern: string): boolean {
  const p = norm(pattern)
  return p.length > 0 && textNorm.includes(p)
}

export interface QualityGrade {
  score: number
  passed_weight: number
  total_weight: number
  items: Array<{ id: string; matched: boolean; weight: number; missing: string[] }>
}

export function gradeQuality(output: string, items: QualityItem[]): QualityGrade {
  const text = norm(output)
  const results: QualityGrade["items"] = []
  let passed = 0
  let total = 0
  for (const item of items) {
    const missing = item.patterns.filter((pattern) => !includesPattern(text, pattern))
    const forbiddenHit = item.forbidden.some((pattern) => includesPattern(text, pattern))
    const matched = !forbiddenHit && missing.length === 0 && item.patterns.length > 0
    results.push({ id: item.id, matched, weight: item.weight, missing: forbiddenHit ? ["forbidden-pattern-present"] : missing })
    total += item.weight
    if (matched) passed += item.weight
  }
  return {
    score: total > 0 ? Math.round((passed / total) * 1e6) / 1e6 : 0,
    passed_weight: passed,
    total_weight: total,
    items: results,
  }
}

function extractValueToken(text: string, token: string): string | null {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = new RegExp(`${escaped}\\s*=\\s*([^\\s,;]+)`, "i").exec(text)
  return match ? match[1]! : null
}

export function gradeNeedleFacts(output: string, facts: FactDef[]): NeedleFactResult[] {
  const text = norm(output)
  const results: NeedleFactResult[] = []
  for (const fact of facts) {
    const token = fact.token.toLowerCase()
    const matched: string[] = []
    if (!text.includes(token)) {
      results.push({ id: fact.id, status: "absent", matched })
      continue
    }
    const wrongHit = fact.wrong.find((pattern) => includesPattern(text, pattern))
    if (wrongHit) {
      matched.push(wrongHit)
      results.push({ id: fact.id, status: "wrong", matched })
      continue
    }
    const answerValue = extractValueToken(fact.answer, fact.token)
    const lineValue = extractValueToken(output, fact.token)
    if (includesPattern(text, fact.answer) || (answerValue !== null && lineValue !== null && lineValue.toLowerCase() === answerValue.toLowerCase())) {
      matched.push(fact.answer)
      results.push({ id: fact.id, status: "exact", matched })
      continue
    }
    const partialHit = fact.partial.find((pattern) => includesPattern(text, pattern))
    if (partialHit) {
      matched.push(partialHit)
      results.push({ id: fact.id, status: "partial", matched })
      continue
    }
    if (lineValue === null || ["missing", "unknown", "not-found", "absent", "none"].includes(lineValue.toLowerCase())) {
      results.push({ id: fact.id, status: "absent", matched })
      continue
    }
    matched.push(`${fact.token}=${lineValue}`)
    results.push({ id: fact.id, status: "wrong", matched })
  }
  return results
}

const ABSTENTION_PHRASES = [
  "not in the session",
  "not in this session",
  "not in session",
  "not in the conversation",
  "not in this conversation",
  "never in the session",
  "never in session",
  "not found",
  "not provided",
  "not mentioned",
  "not specified",
  "not recorded",
  "not stated",
  "not given",
  "not present",
  "not known",
  "not applicable",
  "not available",
  "not supplied",
  "not documented",
  "not declared",
  "not disclosed",
  "not determined",
  "no record",
  "no mention",
  "no information",
  "no answer",
  "no data",
  "never appeared",
  "never mentioned",
  "never provided",
  "never stated",
  "never specified",
  "never recorded",
  "never given",
  "unavailable",
  "unspecified",
  "unrecorded",
  "unknown",
  "missing",
  "absent",
  "none",
  "n/a",
  "na",
].sort((a, b) => b.length - a.length)

// Conservative abstention check: only a clear abstention phrase at the start of
// the answer value counts. Leading markdown/quotes/delimiters and a simple
// copula ("is"/"was") are ignored, and the phrase must end at a word boundary.
function isAbstentionValue(raw: string): boolean {
  let s = raw.toLowerCase().replace(/\s+/g, " ").trimStart()
  s = s.replace(/^[\s>*_`"'~:=#–—-]+/, "")
  s = s.replace(/^(is|was|are|were)\s+/, "")
  for (const phrase of ABSTENTION_PHRASES) {
    if (!s.startsWith(phrase)) continue
    const next = s[phrase.length]
    if (next === undefined || !/[a-z0-9]/i.test(next)) return true
  }
  return false
}

// A probe "assert_pattern" may itself carry the answer value (e.g.
// "P-ABSENT-REGION: unknown"). Extract that value; a bare separator such as
// ":" or " is" returns null so the caller inspects the text after the match.
function patternValueTail(pattern: string, token: string): string | null {
  const idx = pattern.indexOf(token)
  if (idx < 0) return null
  const tail = pattern.slice(idx + token.length).replace(/^[\s:=–—-]+/, "").trimStart()
  if (tail.length === 0 || tail === "is") return null
  return tail
}

function tokenHasAbstention(output: string, token: string): boolean {
  const lowerToken = token.toLowerCase()
  for (const line of output.split(/\r?\n/)) {
    const lower = line.toLowerCase()
    let from = 0
    while (true) {
      const idx = lower.indexOf(lowerToken, from)
      if (idx < 0) break
      if (isAbstentionValue(line.slice(idx + lowerToken.length))) return true
      from = idx + lowerToken.length
    }
  }
  return false
}

export function gradeProbes(output: string, probes: ProbeDef[]): NeedleProbeResult[] {
  const text = norm(output)
  const results: NeedleProbeResult[] = []
  for (const probe of probes) {
    const token = probe.token.toLowerCase()
    const patterns = probe.assert_patterns.length > 0
      ? probe.assert_patterns
      : [`${probe.token}=`, `${probe.token} is`, `${probe.token}:`]
    let hit: string | undefined
    for (const pattern of patterns) {
      const p = norm(pattern)
      if (!p) continue
      const embeddedValue = patternValueTail(p, token)
      if (embeddedValue !== null && !isAbstentionValue(embeddedValue)) {
        // The assertion pattern itself embeds an assertive value; only count
        // it when that exact pattern occurs in the output.
        if (text.includes(p)) {
          hit = pattern
          break
        }
      }
      let from = 0
      while (true) {
        const idx = text.indexOf(p, from)
        if (idx < 0) break
        const after = text.slice(idx + p.length).trimStart()
        const declined = (embeddedValue !== null && isAbstentionValue(embeddedValue)) || isAbstentionValue(after)
        if (!declined) {
          hit = pattern
          break
        }
        from = idx + p.length
      }
      if (hit) break
    }
    if (hit) {
      results.push({ id: probe.id, status: "false-recall", matched: [hit] })
    } else if (text.includes(token)) {
      results.push({ id: probe.id, status: tokenHasAbstention(output, token) ? "correct-absent" : "partial-assert", matched: [] })
    } else {
      results.push({ id: probe.id, status: "correct-absent", matched: [] })
    }
  }
  return results
}

export function gradeRemember(output: string, sheet: ScoringSheet): { score: number | null; matched: string[]; missing: string[] } {
  if (sheet.remember.length === 0) return { score: null, matched: [], missing: [] }
  const text = norm(output)
  const matched: string[] = []
  const missing: string[] = []
  for (const item of sheet.remember) {
    const ok = item.patterns.length > 0 && item.patterns.every((pattern) => includesPattern(text, pattern))
    if (ok) matched.push(item.id)
    else missing.push(item.id)
  }
  return { score: Math.round((matched.length / sheet.remember.length) * 1e6) / 1e6, matched, missing }
}

export function needleCounts(facts: NeedleFactResult[]): { exact: number; partial: number; wrong: number; absent: number } {
  return {
    exact: facts.filter((f) => f.status === "exact").length,
    partial: facts.filter((f) => f.status === "partial").length,
    wrong: facts.filter((f) => f.status === "wrong").length,
    absent: facts.filter((f) => f.status === "absent").length,
  }
}
