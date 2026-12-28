// Safety: utility functions only; no network, no paid calls, never prints secrets.
// Redaction here is byte-level and never logs credential-bearing values.

import { createHash, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import type { PriceSheet, UsageRec } from "./types"

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex")
}

export function shortId(bytes = 6): string {
  return randomBytes(bytes).toString("hex")
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

export function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string")
  if (typeof value === "string") return [value]
  return []
}

export function asNumber(value: unknown, fallback: number | null = null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

export function readJsonFile<T = unknown>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  writeTextSync(path, JSON.stringify(value, null, 2) + "\n")
}

export function writeFile(path: string, value: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

export function writeTextSync(path: string, value: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

export function writeJsonSync(path: string, value: unknown): void {
  writeTextSync(path, JSON.stringify(value, null, 2) + "\n")
}

export function isUnder(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))
}

export function ensureDir(path: string): string {
  mkdirSync(path, { recursive: true })
  return path
}

export function percentile(values: number[], p: number): number | null {
  const nums = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (nums.length === 0) return null
  const index = (nums.length - 1) * p
  const lo = Math.floor(index)
  const hi = Math.ceil(index)
  if (lo === hi) return nums[lo]!
  return nums[lo]! + (nums[hi]! - nums[lo]!) * (index - lo)
}

export function mean(values: number[]): number | null {
  const nums = values.filter((v) => Number.isFinite(v))
  if (nums.length === 0) return null
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

export function round(value: number | null, digits = 6): number | null {
  if (value === null || !Number.isFinite(value)) return null
  const f = 10 ** digits
  return Math.round(value * f) / f
}

export const PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON =
  "bili blocking preflight fold summary usage is not recorded in bili logs, metrics, or manager events; reported unavailable (null), never as zero usage"

export interface CostResult {
  usd: number | null
  complete: boolean
  reason: string | null
  formulaUsd: number | null
  // Price-sheet floor for the dollar cap: the formula total even when the
  // cost is incomplete (unknown reasoning tokens price as 0 in the floor,
  // so the floor understates rather than invents). Metrics keep using
  // formulaUsd (null when incomplete); the cap charges this floor instead
  // of a free $0.
  lowerBoundUsd: number
}

export function computeRequestCost(
  usage: UsageRec,
  kind: "main" | "summary" | "other",
  prices: PriceSheet,
  recordedUsd: number | null,
): CostResult {
  const summariser = kind === "summary"
  const inputPrice = (summariser ? prices.per_million.summariser_input : prices.per_million.input_uncached) / 1_000_000
  const outputPrice = (summariser ? prices.per_million.summariser_output : prices.per_million.output) / 1_000_000
  const reasoningPrice = (summariser ? prices.per_million.summariser_output : (prices.per_million.reasoning ?? prices.per_million.output)) / 1_000_000
  const cachedPrice = prices.per_million.input_cached / 1_000_000
  const cacheWritePrice = prices.per_million.cache_write === null ? null : prices.per_million.cache_write / 1_000_000
  const reasons: string[] = []
  if (usage.cacheWriteTokens > 0 && cacheWritePrice === null) {
    reasons.push("cache_write tokens present but cache_write price is unknown; cost excludes cache writes")
  }
  if (usage.reasoningTokens === null) {
    reasons.push("reasoning tokens unknown; cost cannot price or treat unknown reasoning as zero")
  }
  const complete = reasons.length === 0
  const reasoningTokens = usage.reasoningTokens ?? 0
  const formula =
    usage.inputTokens * inputPrice +
    usage.cacheReadTokens * cachedPrice +
    (usage.cacheWriteTokens * (cacheWritePrice ?? 0)) +
    (usage.outputTokens + reasoningTokens) * (summariser ? outputPrice : reasoningPrice)
  // A recorded $0 is not a measurement when the price sheet still prices the
  // tokens: providers that omit cost report 0, and a measured $0 would sail
  // under --max-cost-usd. Use the formula cost whenever the recorded cost is
  // null, non-finite, or zero against a non-zero formula; cost is then the
  // formula cost or null (incomplete, below) — never a measured $0. A genuinely
  // free run prices to formula 0 as well, so nothing is invented.
  const recordedUsable = recordedUsd !== null && Number.isFinite(recordedUsd) && recordedUsd >= 0 && !(recordedUsd === 0 && formula > 0)
  const usd = recordedUsable ? recordedUsd : formula
  if (!complete) {
    return { usd: null, complete: false, reason: reasons.join("; "), formulaUsd: usage.reasoningTokens === null ? null : formula, lowerBoundUsd: formula }
  }
  return { usd, complete: true, reason: null, formulaUsd: formula, lowerBoundUsd: formula }
}

const SECRET_KEY_RE = /(api[_-]?key|secret|password|passwd|token|authorization|cookie|credential|bearer)/i

export function redactEnv(env: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(env)) {
    if (SECRET_KEY_RE.test(key) && !/TOKEN_MAX|OUTPUT_TOKEN|TOKENIZER/i.test(key)) out[key] = "[REDACTED]"
    else out[key] = value
  }
  return out
}

export function redactText(text: string): string {
  let out = text
  // Authorization headers and common provider key shapes.
  out = out.replace(/(authorization\s*[:=]\s*)([^\s"']+)(\s+[^\s"']+)?/gi, "$1[REDACTED]")
  out = out.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 [REDACTED]")
  out = out.replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, "[REDACTED_KEY]")
  out = out.replace(/\b(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,})\b/g, "[REDACTED_JWT]")
  out = out.replace(/("?(?:api[_-]?key|secret|password|access[_-]?token|authorization)"?\s*[:=]\s*"?)([^"',\s}]+)/gi, "$1[REDACTED]")
  return out
}

export function redactValue(value: unknown): unknown {
  if (typeof value === "string") return redactText(value)
  if (Array.isArray(value)) return value.map(redactValue)
  if (value !== null && typeof value === "object") {
    const rec = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(rec)) {
      if (SECRET_KEY_RE.test(k) && !/tokens?|token_?max|usage|count|limit/i.test(k)) out[k] = "[REDACTED]"
      else out[k] = redactValue(v)
    }
    return out
  }
  return value
}

export function git(args: string[], cwd: string): { ok: boolean; stdout: string; stderr: string } {
  const result = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" })
  return {
    ok: result.exitCode === 0,
    stdout: new TextDecoder().decode(result.stdout).trim(),
    stderr: new TextDecoder().decode(result.stderr).trim(),
  }
}

export function fileSha256(path: string): string | null {
  if (!existsSync(path) || !statSync(path).isFile()) return null
  return sha256Hex(readFileSync(path))
}

export function safeJoin(base: string, ...parts: string[]): string {
  const target = resolve(join(base, ...parts))
  if (!isUnder(target, base)) throw new Error(`path escapes base directory: ${target}`)
  return target
}
