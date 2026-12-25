// Deterministic offline graders for task quality, needle facts and false recall.
// Safety: pure functions over text; no I/O, no network, no secrets.

import type { FactDef, ProbeDef, QualityItem, ScoringSheet } from "./manifest"
import type { NeedleFactResult, NeedleProbeResult } from "./types"

function norm(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
}

function includesPattern(textNorm: string, pattern: string): boolean {
  const p = norm(pattern)
  if (p.length === 0) return false
  return textNorm.includes(p)
}

export function gradeQuality(output: string, items: QualityItem[]): {
  score: number
  passed_weight: number
  total_weight: number
  items: Array<{ id: string; matched: boolean; weight: number; missing: string[] }>
} {
  const text = norm(output)
  const results: Array<{ id: string; matched: boolean; weight: number; missing: string[] }> = []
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

export function gradeRemember(output: string, sheet: ScoringSheet | undefined): number | null {
  if (!sheet || sheet.remember.length === 0) return null
  const text = norm(output)
  let matched = 0
  for (const item of sheet.remember) {
    if (item.patterns.length > 0 && item.patterns.every((pattern) => includesPattern(text, pattern))) matched++
  }
  return sheet.remember.length > 0 ? Math.round((matched / sheet.remember.length) * 1e6) / 1e6 : null
}

export function extractValueToken(text: string, token: string): string | null {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = new RegExp(`${escaped}\\s*=\\s*([^\\s,;]+)`, "i").exec(text)
  return match ? match[1] : null
}

export function gradeNeedleFacts(output: string, facts: FactDef[]): NeedleFactResult[] {
  const text = norm(output)
  const results: NeedleFactResult[] = []
  for (const fact of facts) {
    const token = fact.token.toLowerCase()
    const matched: string[] = []
    let status: NeedleFactResult["status"] = "absent"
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
    if (includesPattern(text, fact.answer) || includesPattern(text, `${fact.token}=${extractValueToken(fact.answer, fact.token) ?? "\u0000"}`)) {
      const answerValue = extractValueToken(fact.answer, fact.token)
      const line = extractValueToken(output, fact.token)
      if (answerValue !== null && line !== null && line.toLowerCase() === answerValue.toLowerCase()) {
        matched.push(fact.answer)
        results.push({ id: fact.id, status: "exact", matched })
        continue
      }
      if (includesPattern(text, fact.answer)) {
        matched.push(fact.answer)
        results.push({ id: fact.id, status: "exact", matched })
        continue
      }
    }
    const partialHit = fact.partial.find((pattern) => includesPattern(text, pattern))
    if (partialHit) {
      matched.push(partialHit)
      results.push({ id: fact.id, status: "partial", matched })
      continue
    }
    const value = extractValueToken(output, fact.token)
    if (value === null) {
      results.push({ id: fact.id, status: "absent", matched })
      continue
    }
    const low = value.toLowerCase()
    if (low === "missing" || low === "unknown" || low === "not-found" || low === "absent" || low === "none") {
      results.push({ id: fact.id, status: "absent", matched })
      continue
    }
    matched.push(`${fact.token}=${value}`)
    results.push({ id: fact.id, status: "wrong", matched })
  }
  return results
}

const DECLINED_WORDS = [
  "unknown", "missing", "unavailable", "absent", "none", "not found",
  "not-found", "not_found", "not provided", "not-provided",
]

export function gradeFalseRecall(output: string, probes: ProbeDef[]): NeedleProbeResult[] {
  const text = norm(output)
  const results: NeedleProbeResult[] = []
  for (const probe of probes) {
    const token = probe.token.toLowerCase()
    const patterns = probe.assert_patterns.length > 0 ? probe.assert_patterns : [`${probe.token}=`, `${probe.token} is`, `${probe.token}:`]
    let hit: string | undefined
    for (const pattern of patterns) {
      const p = norm(pattern)
      if (p.length === 0) continue
      let from = 0
      while (true) {
        const idx = text.indexOf(p, from)
        if (idx < 0) break
        const matchedText = text.slice(idx, idx + p.length)
        const tokenPos = matchedText.indexOf(token)
        const tokenRemainder = tokenPos >= 0 ? matchedText.slice(tokenPos + token.length) : ""
        const following = text.slice(idx + p.length)
        const afterRaw = (tokenRemainder + " " + following).replace(/^[\s:=]+/, "").replace(/^is\s+/, "").trimStart()
        const declinedAfter = DECLINED_WORDS.some((word) => afterRaw.startsWith(word))
        if (!declinedAfter) {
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
      // Mentioning the probe while declining is allowed; only assertions count.
      const declined = [...DECLINED_WORDS, "not in", "cannot", "no record"].some((word) => text.includes(word))
      results.push({ id: probe.id, status: declined ? "correct-absent" : "partial-assert", matched: [] })
    } else {
      results.push({ id: probe.id, status: "correct-absent", matched: [] })
    }
  }
  return results
}

export function buildDeterministicAnswer(taskId: string, visibleText: string, facts: FactDef[], probes: ProbeDef[]): string {
  const visible = visibleText.toLowerCase()
  const lines: string[] = [`# ${taskId} final answer (offline scripted model)`]
  for (const fact of facts) {
    if (visible.includes(fact.token.toLowerCase())) lines.push(fact.answer)
    else lines.push(`${fact.token}=missing`)
  }
  if (taskId === "needle") {
    lines.push("## Constraint check")
    lines.push("loadSettings must use JSON.parse; never use eval or new Function to parse configuration.")
    lines.push("## Decision")
    lines.push("Store snapshots in an append-only journal because a crash during rewrite would lose the only copy.")
  }
  if (taskId === "needle" || probes.length > 0) {
    for (const probe of probes) lines.push(`${probe.token}: unknown`)
  }
  if (taskId === "long-coding") {
    lines.push("tests: pass")
  }
  return lines.join("\n") + "\n"
}
