// The only thing in the adapter that touches the store.
//
// Run: bun checks/ledger-adapter.ts
//
// `scripts/ledger.ts` in the vault repository writes one append-only `events.jsonl` per
// project at `<git-common-dir>/ledger`, or `<dir>/.ledger` outside a repository, with
// `LEDGER_DIR` overriding both. This module finds that file the same way and parses it,
// and it is deliberately the only module in the pair that reads bytes: `ledger-adapter.ts`
// imports nothing from here, so a caller holding records already needs no filesystem.
//
// Every record is held to the shape the writer produces — `seq, ts, actor, item, type,
// prev, data, hash`, with the item and actor patterns the writer enforces. A line that
// fails any of those checks is refused with a named diagnostic and the line number, and
// contributes no record: the adapter must never render a half-parsed line as if the store
// had said it. A refusal is reported, never a silent skip, and a store that cannot be read
// at all is a diagnostic rather than an empty ledger, because "no items" and "no store"
// mean opposite things to a reader.

import { readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import type { LedgerRecord, StoreDiagnostic } from "./ledger-adapter"

export const EVENT_FILENAME = "events.jsonl"
export const STORE_DIRNAME = "ledger"
export const STORE_ENV = "LEDGER_DIR"

/** The writer's own patterns, restated so a record is held to the same shape it was
 * accepted under. `scripts/ledger.ts` refuses to append anything else. */
const ITEM_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,80}$/
const ACTOR_PATTERN = /^(?:agent|human):[A-Za-z0-9._:@-]{2,120}$/
const SHA256_HEX = /^[0-9a-f]{64}$/

export interface StoreRead {
  readonly dir: string | null
  readonly file: string | null
  readonly records: ReadonlyArray<LedgerRecord>
  readonly diagnostics: ReadonlyArray<StoreDiagnostic>
  /** Highest seq among the records actually accepted; 0 when none were. */
  readonly head: number
}

function git(directory: string, args: string[]): string | null {
  const proc = Bun.spawnSync(["git", "-C", resolve(directory), ...args], {
    stdout: "pipe",
    stderr: "ignore",
  })
  if ((proc.exitCode ?? 1) !== 0) return null
  const out = proc.stdout.toString().trim()
  return out ? resolve(out) : null
}

/**
 * Where the store lives for `dir`, by the writer's own rule: `LEDGER_DIR` when it names
 * a directory, else `<git-common-dir>/ledger`, else `<dir>/.ledger`.
 */
export function resolveStoreDir(dir: string = process.cwd()): string {
  const override = process.env[STORE_ENV]
  if (override && override.trim()) return resolve(override)
  const common = git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  return common ? join(common, STORE_DIRNAME) : join(resolve(dir), ".ledger")
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The field that makes a parsed line unfit to be a record, or null when it fits. */
function recordDefect(value: Record<string, unknown>): string | null {
  const { seq, ts, actor, item, type, prev, data, hash } = value
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) return "seq is not a positive integer"
  if (typeof ts !== "string" || Number.isNaN(Date.parse(ts))) return "ts is not a parsable timestamp"
  if (typeof actor !== "string" || !ACTOR_PATTERN.test(actor)) return "actor does not match the ledger actor pattern"
  if (typeof item !== "string" || !ITEM_ID_PATTERN.test(item)) return "item does not match the ledger item pattern"
  if (typeof type !== "string" || type.length === 0) return "type is not a non-empty string"
  if (!(prev === null || typeof prev === "string")) return "prev is neither null nor a string"
  if (!isPlainObject(data)) return "data is not an object"
  if (typeof hash !== "string" || !SHA256_HEX.test(hash)) return "hash is not a lowercase sha256 digest"
  return null
}

/**
 * Parse store text into records and diagnostics.
 *
 * The torn tail is the one case the writer itself names: a final line with no trailing
 * newline that does not parse is an interrupted append, so it is reported as `torn-tail`
 * rather than as corruption. Every other unparsable line is `malformed-json`. Duplicate
 * seqs and sequence gaps are reported because a reader that silently reordered or
 * de-duplicated them would be describing a chain the store does not contain.
 */
export function parseStoreText(text: string, file: string | null): {
  records: LedgerRecord[]
  diagnostics: StoreDiagnostic[]
} {
  const records: LedgerRecord[] = []
  const diagnostics: StoreDiagnostic[] = []
  const lines = text.split("\n")
  const lastContent = text.endsWith("\n") ? -1 : lines.length - 1
  const seen = new Set<number>()

  lines.forEach((raw, index) => {
    if (raw.trim().length === 0) return
    const line = index + 1
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (error) {
      const torn = index === lastContent
      diagnostics.push({
        code: torn ? "torn-tail" : "malformed-json",
        message: torn
          ? `the final line has no trailing newline and does not parse, so the append was interrupted: ${(error as Error).message}`
          : `line does not parse as JSON: ${(error as Error).message}`,
        line,
        seq: null,
      })
      return
    }
    if (!isPlainObject(parsed)) {
      diagnostics.push({
        code: "malformed-record",
        message: `line parses but is not an object (${Array.isArray(parsed) ? "array" : typeof parsed})`,
        line,
        seq: null,
      })
      return
    }
    const defect = recordDefect(parsed)
    const seq = typeof parsed.seq === "number" && Number.isInteger(parsed.seq) ? parsed.seq : null
    if (defect !== null) {
      diagnostics.push({ code: "malformed-record", message: defect, line, seq })
      return
    }
    const record: LedgerRecord = {
      seq: parsed.seq as number,
      ts: parsed.ts as string,
      actor: parsed.actor as string,
      item: parsed.item as string,
      type: parsed.type as string,
      prev: parsed.prev as string | null,
      data: parsed.data as Readonly<Record<string, unknown>>,
      hash: parsed.hash as string,
    }
    if (seen.has(record.seq)) {
      diagnostics.push({
        code: "duplicate-seq",
        message: `seq ${record.seq} already appeared earlier in the store`,
        line,
        seq: record.seq,
      })
      return
    }
    const previous = records[records.length - 1]
    if (previous !== undefined && record.seq !== previous.seq + 1) {
      diagnostics.push({
        code: "sequence-gap",
        message: `expected seq ${previous.seq + 1} after seq ${previous.seq}, found ${record.seq}`,
        line,
        seq: record.seq,
      })
    }
    seen.add(record.seq)
    records.push(record)
  })

  if (file !== null) {
    diagnostics.sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
  }
  return { records, diagnostics }
}

/**
 * Read the store for `dir` (or an explicit store directory).
 *
 * A missing file is an empty store — the writer creates it on first append — but a store
 * path that exists and cannot be read is refused, named, and yields no records. Passing a
 * `dir` that is itself an existing directory holding `events.jsonl` reads it directly, so a
 * caller and a check can name the store without a repository around it.
 */
export function readStore(dir: string = process.cwd()): StoreRead {
  // A directory holding `events.jsonl` *is* the store; anything else is resolved by the
  // writer's rule. Testing for the file rather than for a directory matters: a reader
  // handed a repository root must find `<git-common-dir>/ledger`, and treating the root
  // as the store would report an empty ledger beside a populated one.
  const named = resolve(dir)
  const storeDir = isFile(join(named, EVENT_FILENAME)) ? named : resolveStoreDir(dir)
  const file = join(storeDir, EVENT_FILENAME)

  let text: string
  try {
    text = readFileSync(file, "utf8")
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === "ENOENT") {
      return { dir: storeDir, file: null, records: [], diagnostics: [], head: 0 }
    }
    return {
      dir: storeDir,
      file,
      records: [],
      diagnostics: [
        {
          code: "unreadable-store",
          message: `cannot read ${file}: ${(error as Error).message}`,
          line: null,
          seq: null,
        },
      ],
      head: 0,
    }
  }

  const parsed = parseStoreText(text, file)
  const head = parsed.records.reduce((max, record) => (record.seq > max ? record.seq : max), 0)
  return { dir: storeDir, file, records: parsed.records, diagnostics: parsed.diagnostics, head }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}
