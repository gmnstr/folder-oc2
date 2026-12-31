// Byte-exact capture of one wire body.
//
// The whole point of a wire boundary is that the thing recorded is the byte
// string that left the process, not a value that was parsed and re-serialised:
// `JSON.stringify(JSON.parse(body))` drops whitespace, reorders nothing but
// re-encodes escapes, and a provider's prefix cache is keyed on *bytes*. So the
// artifact carries base64 of the raw bytes (`b64`) as the authoritative field,
// and a decoded `text` only when decoding and re-encoding reproduces exactly
// those bytes. Nothing downstream may reconstruct a body from its parsed form.
//
// Token counts use the same convention as the rest of this repository
// (`project/src/` bills `chars / 4`), so a stub's numbers and a route's numbers
// are read in one unit. `charsPerToken` is a parameter because the convention is
// an estimate, not a measurement.

export interface CapturedBytes {
  /** Base64 of the exact bytes on the wire. Round-trips through `restoreBytes`. */
  readonly b64: string
  /** The same bytes as UTF-8 text, or null when they are not exactly that text. */
  readonly text: string | null
  /** Hex SHA-256 of the exact bytes: the identity a prefix comparison uses. */
  readonly sha256: string
  readonly bytes: number
}

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()

export function describeBytes(raw: Uint8Array): CapturedBytes {
  let text: string | null = null
  try {
    const decoded = decoder.decode(raw)
    // `fatal` proves the bytes are UTF-8; the re-encode proves the text is the
    // same bytes and not a normalised or BOM-stripped form of them.
    if (equal(encoder.encode(decoded), raw)) text = decoded
  } catch {
    text = null
  }
  return { b64: Buffer.from(raw).toString("base64"), text, sha256: sha256Hex(raw), bytes: raw.byteLength }
}

export function restoreBytes(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, "base64"))
}

export function sha256Hex(raw: Uint8Array): string {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update(raw)
  return hasher.digest("hex")
}

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false
  for (let i = 0; i < a.byteLength; i += 1) if (a[i] !== b[i]) return false
  return true
}

/** The length of the longest common byte prefix. This is the match a provider's
 * prefix cache performs; how it is then rounded to tokens is the tariff's rule. */
export function commonPrefix(a: Uint8Array, b: Uint8Array): number {
  const limit = Math.min(a.byteLength, b.byteLength)
  let i = 0
  while (i < limit && a[i] === b[i]) i += 1
  return i
}

export function tokensOf(bytes: number, charsPerToken = 4): number {
  return Math.ceil(bytes / charsPerToken)
}
