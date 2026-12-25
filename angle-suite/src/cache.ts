// Cache-preservation measurement: byte diff of consecutive normalized request bodies.
// cache_control markers are removed before diffing/byte hashing so movement of
// those markers alone never counts as changed bytes.
// Safety: pure functions; no I/O, no network.

import type { RequestRec } from "./types"

export function stripCacheControl(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => stripCacheControl(item))
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === "cache_control" || key === "cacheControl") continue
      out[key] = stripCacheControl(inner)
    }
    return out
  }
  return value
}

export function normalizeRequestBodyText(rawText: string): string {
  try {
    const parsed = JSON.parse(rawText) as unknown
    return JSON.stringify(stripCacheControl(parsed))
  } catch {
    return rawText
  }
}

export function normalizeRequestBodyJson(value: unknown): string {
  return JSON.stringify(stripCacheControl(value))
}

export interface BodyDiff {
  changedBytes: number
  stablePrefixBytes: number
  prevBytes: number
  stableRatio: number | null
}

export function diffNormalizedBodies(prev: string | null, next: string): BodyDiff {
  const nextBuf = Buffer.from(next, "utf8")
  if (prev === null) {
    return { changedBytes: nextBuf.length, stablePrefixBytes: 0, prevBytes: 0, stableRatio: null }
  }
  const prevBuf = Buffer.from(prev, "utf8")
  const minLen = Math.min(prevBuf.length, nextBuf.length)
  let prefix = 0
  while (prefix < minLen && prevBuf[prefix] === nextBuf[prefix]) prefix++
  let suffix = 0
  const maxSuffix = Math.min(prevBuf.length, nextBuf.length) - prefix
  while (suffix < maxSuffix && prevBuf[prevBuf.length - 1 - suffix] === nextBuf[nextBuf.length - 1 - suffix]) suffix++
  const stable = prefix + suffix
  const changed = prevBuf.length + nextBuf.length - 2 * stable
  const stableRatio = prevBuf.length > 0 ? Math.round((prefix / prevBuf.length) * 1e6) / 1e6 : null
  return {
    changedBytes: Math.max(0, changed),
    stablePrefixBytes: prefix,
    prevBytes: prevBuf.length,
    stableRatio,
  }
}

/** Fill cacheChanged for a sequence of requests given their normalized bodies. */
export function attachCacheDiffs(requests: RequestRec[], normalizedBodies: Map<number, string>): void {
  let previous: string | null = null
  for (const request of requests) {
    const body = normalizedBodies.get(request.seq)
    if (body === undefined) continue
    request.cacheChanged = diffNormalizedBodies(previous, body)
    previous = body
  }
}

export interface BodyRowInput {
  role: string
  text: string
  cacheControl?: boolean
}

/** Deterministic request body used by replay tapes; cache_control placement is irrelevant after normalization. */
export function buildReplayBody(model: string, rows: BodyRowInput[], toolNames: string[]): unknown {
  const messages = rows.map((row, index) => {
    const content: Record<string, unknown> = { type: "text", text: row.text }
    if (row.cacheControl || (index === rows.length - 1 && rows.length % 2 === 0)) {
      content.cache_control = { type: "ephemeral" }
    }
    return { role: row.role, content: [content] }
  })
  const tools = toolNames.map((name) => ({ name, description: `offline stub tool ${name}`, input_schema: { type: "object", properties: {} } }))
  return {
    model,
    max_tokens: 256,
    system: "offline angle-suite scripted session",
    tools,
    messages,
  }
}
