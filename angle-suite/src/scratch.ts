// Scratch-root validation for offline writes and temporary/fixture directories.
// Safety: pure path checks; never logs/echoes invalid raw input, never creates or
// removes anything.

import { existsSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"

export const DEFAULT_SCRATCH_ROOT = "/tmp/work"

/**
 * Validate an explicit scratch root: absolute, non-empty, not filesystem root,
 * no control characters, and (when present) a directory. Invalid input is not
 * echoed in the error message so accidental sensitive path values are not
 * printed.
 */
export function validateScratchRoot(input: string): string {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new Error("--scratch-root must be a non-empty absolute path")
  }
  if (/[\u0000-\u001f\u007f]/.test(input)) {
    throw new Error("--scratch-root contains invalid control characters")
  }
  if (!isAbsolute(input)) {
    throw new Error("--scratch-root must be an absolute path")
  }
  const resolved = resolve(input)
  if (resolved === "/") {
    throw new Error("--scratch-root must not be the filesystem root /")
  }
  if (existsSync(resolved) && !statSync(resolved).isDirectory()) {
    throw new Error("--scratch-root must be a directory path")
  }
  return resolved
}

/** True only for a path strictly beneath (not equal to) root. Lexical after resolve. */
export function isStrictlyInside(root: string, candidate: string): boolean {
  const rel = relative(root, resolve(candidate))
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel)
}

/** Guard a write destination; returns the resolved candidate. */
export function assertInsideScratchRoot(scratchRoot: string, candidate: string, label = "--out"): string {
  const root = validateScratchRoot(scratchRoot)
  const target = resolve(candidate)
  if (!isStrictlyInside(root, target)) {
    throw new Error(`${label} must be beneath the scratch root (got ${target})`)
  }
  return target
}
