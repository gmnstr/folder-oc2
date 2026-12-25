// Deterministic offline tokenizer proxy and hashing helpers.
// Safety: pure functions; no I/O, no network, no secrets.

import { createHash } from "node:crypto"

export const TOKENIZER_ID = "offline-char4-v1"
export const TOKENIZER_NOTE = "proxy tokenizer: ceil(UTF-8 bytes / 4); deterministic, independent of provider tokenizers"

/** Deterministic offline proxy for token count. Never presented as a provider tokenizer. */
export function countTokens(text: string): number {
  if (text.length === 0) return 0
  const bytes = Buffer.byteLength(text, "utf8")
  return Math.ceil(bytes / 4)
}

export function countJsonTokens(value: unknown): number {
  return countTokens(JSON.stringify(value))
}

export function sha256Hex(text: string | Uint8Array): string {
  const hash = createHash("sha256")
  if (typeof text === "string") hash.update(text, "utf8")
  else hash.update(text)
  return hash.digest("hex")
}

export function shortHash(text: string, length = 16): string {
  return sha256Hex(text).slice(0, length)
}

/** Deterministic string-key sorted JSON; used for metrics hashes and tape hashing. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return "[" + value.map((item) => canonicalJson(item)).join(",") + "]"
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
  return "{" + keys.map((key) => JSON.stringify(key) + ":" + canonicalJson(record[key])).join(",") + "}"
}

export function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n"
}

/** Deterministic pseudo-random sequence (mulberry32), copied from the prior harness. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function seedFromString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
    h >>>= 0
  }
  return h === 0 ? 1 : h
}

const WORDS = [
  "angle", "kernel", "fold", "ledger", "carry", "row", "bound", "summary",
  "checkpoint", "handle", "projection", "cache", "prefix", "tail", "budget",
  "window", "session", "turn", "tool", "result", "record", "retain", "release",
  "evidence", "fixture", "scenario", "metric", "delta", "report", "stable",
  "hash", "token", "stream", "local", "manager", "daemon", "plugin", "request",
  "response", "context", "growth", "retrieval", "search", "expand", "floor",
  "margin", "seal", "mark", "signal", "trace",
]

/** Reproducible filler text with no secret or real material. */
export function seededText(seed: number | string, lines: number, wordsPerLine: number, tag = "row"): string {
  const rnd = mulberry32(typeof seed === "string" ? seedFromString(seed) : seed)
  const out: string[] = []
  for (let i = 0; i < lines; i++) {
    const words: string[] = []
    for (let j = 0; j < wordsPerLine; j++) words.push(WORDS[Math.floor(rnd() * WORDS.length)])
    out.push(`${tag}-${i}: ${words.join(" ")}`)
  }
  return out.join("\n") + "\n"
}

/** Filler sized approximately to a token count under the offline proxy. */
export function seededTextForTokens(seed: number | string, tokens: number, tag = "row"): string {
  const seedNum = typeof seed === "string" ? seedFromString(seed) : seed
  if (tokens <= 1) return tag
  const targetChars = tokens * 4
  const header = `${tag} `
  const oneLine = seededText(seedNum, 4, 24, tag).replace(/\n/g, " ")
  let text = header
  let counter = 0
  while (text.length < targetChars) {
    const piece = `${oneLine} [${counter}] `
    text += piece.length > 4096 ? piece.slice(0, 4096) : piece
    counter++
  }
  text = text.slice(0, targetChars)
  return text.length < targetChars ? text + " ".repeat(targetChars - text.length) : text
}

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value))
}

export function round(value: number, digits = 6): number {
  if (!Number.isFinite(value)) return value
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
