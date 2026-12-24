/**
 * Shared loaders and parsers for the two folder-oc2 summary graders.
 *
 * The graders exist because the committed artifacts cannot be graded by
 * themselves: a summary's body never reaches a log line (`plugin/index.ts:1556`
 * records durations and counts only, REVIEW-2026-11-13 F2), so fact retention
 * had never been scored (REPLAY-EVIDENCE.md §8). `checks/real-summary-capture.ts`
 * records the prompt, the body and every expansion the harness asked for; these
 * helpers turn that capture into the shapes the graders compare.
 *
 * Everything here is a pure function of the capture files. No model, no network,
 * no daemon: a grader's verdict must be reproducible from the bytes on disk.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

// ---------------------------------------------------------------------------
// Capture records
// ---------------------------------------------------------------------------

export interface RowRecord {
  id: string
  role: string
  text: string
  at?: string
}

export interface SummaryRecord {
  seq: number
  at?: string
  kind: "fold" | "rollup"
  prompt: string
  promptChars?: number
  outChars?: number
  answerTokens?: number
  sections?: number
  model?: unknown
  ms?: number
  text: string
}

export interface ExpandRecord {
  seq: number
  handle: string
  page: number | null
  part: number | null
  depth: string | null
  query: string | null
  ok: boolean
  chars: number
  pages: number | null
  reported: number | null
  error: string | null
  ms: number
  text: string
}

export interface Capture {
  dir: string
  summaries: SummaryRecord[]
  rows: RowRecord[]
  expands: ExpandRecord[]
  /** Each context-hook request: the ordered row ids the host dispatched. */
  dispatches: DispatchRecord[]
}

export interface DispatchRecord {
  seq: number
  at?: string
  order: number
  ids: string[]
  /** Checkpoint handles the request carried in id-less envelope messages. */
  handles?: string[]
}

export function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return []
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as T)
}

/**
 * Where a capture's files live, if there is one.
 *
 * The same run directory may be written by the replay engine alone (`summary.json`,
 * `summaries.jsonl`, `records.jsonl` — metadata only) or by the engine behind the
 * capture proxy (`cap/capture/` or `capture/`, which add bodies, rows, expansions
 * and dispatches). A capture is optional: the graders accept a bare run directory
 * and say which surfaces it cannot grade, rather than refusing the input.
 */
export function captureDirOf(dir: string): string | null {
  for (const candidate of [
    join(dir, "run", "cap", "capture"),
    join(dir, "run", "capture"),
    join(dir, "cap", "capture"),
    join(dir, "capture"),
    join(dir, "run"),
    dir,
  ]) {
    const file = join(candidate, "summaries.jsonl")
    if (!existsSync(file)) continue
    // A run's own summaries.jsonl carries metadata only; a capture's carries the body.
    const first = readJsonl<SummaryRecord>(file)[0]
    if (first === undefined) continue
    if (typeof first.prompt === "string" || typeof first.text === "string") return candidate
  }
  return null
}

/**
 * Where a run's own artifacts live.
 *
 * The replay engine writes `summary.json` / `summaries.jsonl` / `records.jsonl`
 * into the run directory it was given; a real arm nests them under `<seed>/run/`
 * with `calls.jsonl` beside them. Both are accepted, so a grader invocation takes
 * the same path whatever produced it.
 */
export function runDirOf(dir: string): string {
  for (const candidate of [join(dir, "run"), dir]) {
    if (existsSync(join(candidate, "summaries.jsonl")) || existsSync(join(candidate, "summary.json"))) return candidate
  }
  return dir
}

/** Load one capture. `dir` may be the run dir (holding `capture/` or `cap/capture/`),
 *  the capture directory itself, or a bare run dir — in which case this throws and
 *  the caller reports the bodies as ungraded instead. */
export function loadCapture(dir: string): Capture {
  const base = captureDirOf(dir) ?? dir
  const capture: Capture = {
    dir: base,
    summaries: readJsonl<SummaryRecord>(join(base, "summaries.jsonl")),
    rows: readJsonl<RowRecord>(join(base, "rows.jsonl")),
    expands: readJsonl<ExpandRecord>(join(base, "expands.jsonl")),
    dispatches: readJsonl<DispatchRecord>(join(base, "dispatches.jsonl")),
  }
  if (capture.summaries.length === 0) throw new Error(`${base}: no summaries.jsonl — run the capture proxy first`)
  if (capture.rows.length === 0) throw new Error(`${base}: no rows.jsonl — the capture proxy saw no context rows`)
  return capture
}

/** The run's own `summary.json` (harness fields), when the capture sits inside a
 *  replay run dir. `recoverable`, `final_expand` and `final` are the harness's
 *  own report of the expansion surface and the graders cross-check against them
 *  rather than re-deriving the lookup. */
export function loadRunSummary(dir: string): any | null {
  const base = runDirOf(dir)
  for (const candidate of [join(base, "summary.json"), `${base}--summary.json`, join(base, "..", "summary.json")]) {
    if (existsSync(candidate)) return JSON.parse(readFileSync(candidate, "utf8"))
  }
  return null
}

/** A run's own metadata log (`summaries.jsonl`): `{invocation,kind,target,bound,replaced,
 *  promptChars,outChars,sections,answered,mode}`, no body text. Also accepts the
 *  `--`-suffixed artifact naming (`<prefix>--summaries.jsonl`). */
export function loadRunSummaries(dir: string): any[] {
  const base = runDirOf(dir)
  for (const candidate of [join(base, "summaries.jsonl"), `${base}--summaries.jsonl`]) {
    const records = readJsonl<any>(candidate)
    if (records.length > 0) return records
  }
  return []
}

/** A run's per-invocation records (`records.jsonl`), when present. */
export function loadRunRecords(dir: string): any[] {
  const base = runDirOf(dir)
  for (const candidate of [join(base, "records.jsonl"), `${base}--records.jsonl`]) {
    const records = readJsonl<any>(candidate)
    if (records.length > 0) return records
  }
  return []
}

/**
 * A run's per-call provider usage (`calls.jsonl`), when present.
 *
 * A real arm logs one line per summariser call beside the run: provider, model,
 * the tokens the provider billed. The graders do not need it — every fidelity
 * verdict is computed from the body text and the prompt's own row rendering — so
 * this is carried for reporting only and its absence is not a failure.
 */
export function loadCalls(dir: string): any[] {
  const base = runDirOf(dir)
  for (const candidate of [join(base, "calls.jsonl"), `${base}--calls.jsonl`, join(dir, "calls.jsonl")]) {
    const records = readJsonl<any>(candidate)
    if (records.length > 0) return records
  }
  return []
}

/**
 * Open one run directory (or `--`-prefixed artifact triple) as the graders need it.
 *
 * `capture` is null when the run was not produced behind the capture proxy: the
 * metadata surfaces stay gradable, and the body/row surfaces are reported as
 * ungraded instead of failing the run.
 */
export interface Run {
  dir: string
  summary: any | null
  summaries: any[]
  records: any[]
  /** Per-call provider usage, when the arm logged it. Reporting only. */
  calls: any[]
  capture: Capture | null
  /** Why the capture is absent, for the report. */
  captureMiss: string | null
}

const RECORDED = join(import.meta.dir, "fixtures", "real-summary")
const RECORDED_FILES = [
  "capture/rows.jsonl",
  "capture/summaries.jsonl",
  "capture/expands.jsonl",
  "capture/dispatches.jsonl",
  "run/summary.json",
  "run/summaries.jsonl",
  "run/records.jsonl",
]

/**
 * Unpack the recorded run the graders use when no directory is named, and return
 * where it is. See `fixtures/real-summary/README.md` for where it came from. A
 * missing file throws: a partly recorded run would be graded on less than it claims.
 */
export function recordedRun(): string {
  const dir = mkdtempSync(join(tmpdir(), "real-summary-"))
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }))
  for (const file of RECORDED_FILES) {
    const target = join(dir, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, Bun.gunzipSync(readFileSync(join(RECORDED, `${file}.gz`))))
  }
  return dir
}

export function openRun(dir: string): Run {
  const captureBase = captureDirOf(dir)
  const summary = loadRunSummary(dir)
  const summaries = loadRunSummaries(dir)
  const records = loadRunRecords(dir)
  const calls = loadCalls(dir)
  let capture: Capture | null = null
  let captureMiss: string | null = null
  if (captureBase !== null) {
    capture = {
      dir: captureBase,
      summaries: readJsonl<SummaryRecord>(join(captureBase, "summaries.jsonl")),
      rows: readJsonl<RowRecord>(join(captureBase, "rows.jsonl")),
      expands: readJsonl<ExpandRecord>(join(captureBase, "expands.jsonl")),
      dispatches: readJsonl<DispatchRecord>(join(captureBase, "dispatches.jsonl")),
    }
    if (capture.rows.length === 0 && capture.expands.length === 0) {
      captureMiss = `${captureBase}: capture has bodies but no rows.jsonl/expands.jsonl (row-level grading unavailable)`
    }
  } else if (summaries.length > 0 && typeof summaries[0]?.text !== "string" && typeof summaries[0]?.prompt !== "string") {
    captureMiss = `${dir}: summaries.jsonl carries metadata only (no prompt, no body) — run the capture proxy for body grading`
  } else {
    captureMiss = `${dir}: no run artifacts found (looked for summary.json / summaries.jsonl / records.jsonl and a capture)`
  }
  return { dir, summary, summaries, records, calls, capture, captureMiss }
}

// ---------------------------------------------------------------------------
// Ground truth: one FACT per user row, tag is sha256(`fact-<seed>-<turn>`)[0:12]
// ---------------------------------------------------------------------------

export interface Fact {
  /** `FACT-<n>` as written in the row. */
  id: string
  n: number
  /** The 12-hex build tag the row defines. */
  tag: string
  /** Row that defines it, when the row was captured. */
  rowId: string | null
}

const ROW_FACT = /FACT-(\d+): the build tag for turn (\d+) is ([0-9a-f]{12})/g

export function factTag(seed: number, turn: number): string {
  return createHash("sha256").update(`fact-${seed}-${turn}`).digest("hex").slice(0, 12)
}

/** Facts a row defines, read from the row text itself. The row is the only
 *  authority for a tag: comparing a summary against another summary could let
 *  two summaries agree on the same corruption. */
export function factsOfRow(row: RowRecord): Fact[] {
  const found: Fact[] = []
  const text = row.text ?? ""
  ROW_FACT.lastIndex = 0
  for (let m = ROW_FACT.exec(text); m !== null; m = ROW_FACT.exec(text)) {
    const n = Number(m[1])
    if (Number(m[2]) !== n) continue
    found.push({ id: `FACT-${n}`, n, tag: m[3], rowId: row.id })
  }
  return found
}

export function factMap(rows: RowRecord[]): Map<number, Fact> {
  const map = new Map<number, Fact>()
  for (const row of rows) for (const fact of factsOfRow(row)) map.set(fact.n, fact)
  return map
}

// ---------------------------------------------------------------------------
// Prompt parsing: what the fold was asked, over which rows, in which sections
// ---------------------------------------------------------------------------

export interface SourceUnit {
  index: number
  total: number
  /** Tokens of history this unit stands for, from its header. */
  replaced: number
  /** Tokens asked for this unit. */
  ask: number
  /** Tokens above which this unit's answer is refused. */
  bound: number
  /** Row ids rendered under this unit, in prompt order. */
  rows: string[]
  /** Earlier summary bodies rendered under this unit (rollup inputs). */
  inputs: string[]
}

export interface Source {
  ask: number
  bound: number
  replaced: number
  declaredSections: number
  units: SourceUnit[]
  /** Every row id rendered anywhere in the prompt, in order. */
  rows: string[]
}

const NUM = (text: string, pattern: RegExp): number => {
  const m = pattern.exec(text)
  return m === null ? -1 : Number(m[1])
}

export function parseSource(prompt: string, kind: "fold" | "rollup"): Source {
  const ask = NUM(prompt, /Write at most (\d+) tokens/)
  const bound = NUM(prompt, /a summary longer than (\d+) tokens is refused/)
  const replaced = NUM(prompt, /stands for (\d+) tokens of history/)
  const headers = [...prompt.matchAll(/^=== section (\d+) of (\d+) ===$/gm)]
  const declaredSections = headers.length
  const units: SourceUnit[] = []
  if (declaredSections === 0) {
    const rows = [...prompt.matchAll(/^### (\S+) \((?:message|row)\)$/gm)].map((m) => m[1])
    const inputs = splitInputs(prompt)
    units.push({ index: 1, total: 1, replaced, ask, bound, rows, inputs })
  } else {
    for (let at = 0; at < headers.length; at += 1) {
      const header = headers[at]
      const start = (header.index ?? 0) + header[0].length
      const end = at + 1 < headers.length ? headers[at + 1].index ?? prompt.length : prompt.length
      const region = prompt.slice(start, end)
      const meta = /\(this section stands for (\d+) tokens of history; at most (\d+) tokens are asked, and more than (\d+) is refused\)/.exec(region)
      units.push({
        index: Number(header[1]),
        total: Number(header[2]),
        replaced: meta === null ? -1 : Number(meta[1]),
        ask: meta === null ? -1 : Number(meta[2]),
        bound: meta === null ? -1 : Number(meta[3]),
        rows: [...region.matchAll(/^### (\S+) \((?:message|row)\)$/gm)].map((m) => m[1]),
        inputs: splitInputs(region),
      })
    }
  }
  if (kind === "rollup" && units.length === 1) units[0].inputs = splitInputs(prompt)
  return { ask, bound, replaced, declaredSections, units, rows: units.flatMap((unit) => unit.rows) }
}

/** Row id → the text the prompt rendered under it. The prompt is the authority
 *  for what the summariser was shown: a real summariser can only be graded
 *  against its own input, not against a second transcript of the same rows. */
export function parsePromptRows(prompt: string): Map<string, string> {
  const headings = [...prompt.matchAll(/^### (\S+) \((?:message|row)\)$/gm)]
  const out = new Map<string, string>()
  for (let at = 0; at < headings.length; at += 1) {
    const heading = headings[at]
    const start = (heading.index ?? 0) + heading[0].length
    const nextHeading = headings[at + 1]?.index ?? prompt.length
    const nextSection = /^=== section \d+ of \d+ ===$/m.exec(prompt.slice(start))?.index
    const end = nextSection === undefined ? nextHeading : Math.min(nextHeading, start + nextSection)
    out.set(heading[1], prompt.slice(start, end))
  }
  return out
}

/** Facts a block of prompt text defines, keyed by FACT number. */
export function factsOfText(text: string, rowId: string | null): Fact[] {
  return factsOfRow({ id: rowId ?? "", role: "prompt", text })
}

/** Rollup prompts render each earlier body after `### earlier summary (block N)`. */
function splitInputs(text: string): string[] {
  const markers = [...text.matchAll(/^### earlier summary \(block \d+\)$/gm)]
  const bodies: string[] = []
  for (let at = 0; at < markers.length; at += 1) {
    const start = (markers[at].index ?? 0) + markers[at][0].length
    const end = at + 1 < markers.length ? markers[at + 1].index ?? text.length : text.length
    bodies.push(text.slice(start, end).trim())
  }
  return bodies
}

// ---------------------------------------------------------------------------
// Body parsing and assertion extraction
// ---------------------------------------------------------------------------

export interface BodyUnit {
  index: number
  total: number
  text: string
}

export interface Body {
  units: BodyUnit[]
  /** True when the body carries `=== section i of N ===` headers. */
  sectioned: boolean
  /** Headers whose index/total fall outside 1..total. */
  badHeaders: string[]
}

export function parseBody(body: string): Body {
  const headers = [...body.matchAll(/^=== section (\d+) of (\d+) ===$/gm)]
  if (headers.length === 0) return { units: [], sectioned: false, badHeaders: [] }
  const units: BodyUnit[] = []
  const badHeaders: string[] = []
  for (let at = 0; at < headers.length; at += 1) {
    const header = headers[at]
    const index = Number(header[1])
    const total = Number(header[2])
    if (index < 1 || index > total) badHeaders.push(header[0])
    const start = (header.index ?? 0) + header[0].length
    const end = at + 1 < headers.length ? headers[at + 1].index ?? body.length : body.length
    units.push({ index, total, text: body.slice(start, end) })
  }
  return { units, sectioned: true, badHeaders }
}

export interface Assertion {
  n: number
  id: string
  /** The 12-hex tag written next to the id, or null when none was written. */
  tag: string | null
  /** Raw text of the mention, for evidence. */
  raw: string
}

/** Mentions of a FACT and the tag asserted for it.
 *
 *  The form the prompt asks for is `FACT-<n>: … <12 hex>`; a real summariser may
 *  write `FACT-<n> (tag <12 hex>)` or drop the tag. A 12-hex token is only taken
 *  as this fact's tag when it sits in the same line and is not part of a longer
 *  hex run (the posts also carry 16-hex digests). */
export function assertions(text: string): Assertion[] {
  const found: Assertion[] = []
  for (const line of text.split("\n")) {
    const ids = [...line.matchAll(/FACT-(\d+)/g)]
    if (ids.length === 0) continue
    // A body that writes "No `FACT-36` / build tag for turn 36 is present"
    // mentions the id to deny it. Counting that as an assertion of FACT-36
    // would report a fact the body says is missing as one it asserts — and, on
    // a fold, as an out-of-scope claim.
    const negated = /\b(?:no|not|never|absent|missing|without|none)\b/i.exec(line)
    if (negated !== null && (negated.index ?? 0) < (ids[0].index ?? 0)) continue
    if (ids.length === 1) {
      // The tag is the one written AFTER the id — the stub's `FACT-7: the build
      // tag for turn 7 is <tag>` order. A line that names an id only to deny or
      // cross-reference it (`(T18 from older block1; … lacks FACT-18)`) has no
      // following tag, so it pairs with none; taking the first tag on the line
      // would hand that id a tag that belongs to another fact.
      const from = (ids[0].index ?? 0) + ids[0][0].length
      const tag = [...line.slice(from).matchAll(/(?<![0-9a-fA-F])([0-9a-f]{12})(?![0-9a-fA-F])/g)].map((m) => m[1])[0]
      found.push({ n: Number(ids[0][1]), id: ids[0][0], tag: tag ?? null, raw: line.trim() })
      continue
    }
    // Several ids on one line: pair each id with the tag that follows it, if any.
    for (let at = 0; at < ids.length; at += 1) {
      const from = (ids[at].index ?? 0) + ids[at][0].length
      const to = at + 1 < ids.length ? ids[at + 1].index ?? line.length : line.length
      const tag = [...line.slice(from, to).matchAll(/(?<![0-9a-fA-F])([0-9a-f]{12})(?![0-9a-fA-F])/g)].map((m) => m[1])[0]
      found.push({ n: Number(ids[at][1]), id: ids[at][0], tag: tag ?? null, raw: line.trim() })
    }
  }
  return found
}

export interface TagMention {
  tag: string
  /** The fact the tag is written beside, or null when the line names none. */
  ref: number | null
  line: string
}

const REF_BEFORE = /(?:FACT-|\bT)(\d+)|[Tt]urn\s+(\d+)/g

/** A fact id written as a bare number in front of a tag: `Build tags: 126 \`3cf2…\`; 127 \`24cc…\``.
 *  Real bodies elide the `T` after the first id in a list, so the id-token reader misses
 *  every later tag and the first id then claims them all. */
const BARE_REF_BEFORE = /(?:^|[;,(])\s*`?(\d{1,3})`?\s*[=:]?\s*`?$/

/** A range header: `T1–T18:`, `T19–T34:`, `turns 118–121:`, `Turn 1–18`. */
const RANGE_HEADER = /(?:\bT|FACT-|\b[Tt]urns?\s*)(\d+)\s*[–—-]\s*(?:\bT|FACT-|(?:[Tt]urns?\s*))?(\d+)/

/** Every 12-hex build tag a body writes, with the fact it is written next to.
 *
 *  The stub writes `FACT-7: the build tag for turn 7 is <tag>`, but a real model
 *  rephrases: `- Turn 7: \`<tag>\`` (frozen folds), `Build tags: Turn 7 \`<tag>\``
 *  (batched folds), `T7 \`<tag>\`` (rollups). Every one of those carries the fact
 *  — the id and the tag are both there, in a phrasing the prompt never dictated.
 *  So the tag is what is looked for, and the nearest reference before it on the
 *  same line is what says which fact the body claims it belongs to; a tag in a
 *  bare list belongs to no stated fact.
 *
 *  `assertions` keeps the stub's id-first reading (an id and the tag written
 *  beside it), which a real body rarely satisfies; this reader is the one that
 *  works on both, and the fidelity grader and the retrieval fact split both use
 *  it so they cannot disagree about which facts a body carries.
 *
 *  Two phrasings a real model uses that the id-token reader alone gets wrong,
 *  both handled here without loosening the pairing claim:
 *
 *  - an enumerated range, `- T1–T18: \`7742…\`, \`d054…\`, … , \`72aa…\``, where one
 *    header names both ends and the tags follow in order. When the number of
 *    tags on the line equals the range's width, tag k belongs to `start + k`;
 *  - an elided list, `- Build tags: 126 \`3cf2…\`; 127 \`24cc…\``, where only the
 *    first id carries the `T`. A bare number immediately in front of a tag is a
 *    reference to that fact.
 *
 *  Neither rule assumes the tags are correct: a wrong tag under a positional
 *  slot still resolves to a different fact's owner and stays a misattribution. */
export function tagMentions(text: string): TagMention[] {
  const found: TagMention[] = []
  for (const line of text.split("\n")) {
    const tags = [...line.matchAll(/(?<![0-9a-fA-F])([0-9a-f]{12})(?![0-9a-fA-F])/g)]
    if (tags.length === 0) continue
    const range = RANGE_HEADER.exec(line)
    const from = range === null ? null : Number(range[1])
    const to = range === null ? null : Number(range[2])
    const rest = [...tags]
    if (from !== null && to !== null && to >= from && rest.length >= to - from + 1) {
      const width = to - from + 1
      for (let index = 0; index < width; index += 1) {
        found.push({ tag: rest[index][1], ref: from + index, line: line.trim() })
      }
      rest.splice(0, width)
    }
    if (rest.length === 0) continue
    const refs: Array<{ at: number; n: number }> = []
    for (const hit of line.matchAll(REF_BEFORE)) {
      const n = Number(hit[1] ?? hit[2])
      if (Number.isFinite(n)) refs.push({ at: hit.index ?? 0, n })
    }
    for (const hit of rest) {
      const at = hit.index ?? 0
      const bare = BARE_REF_BEFORE.exec(line.slice(0, at))
      const before = refs.filter((ref) => ref.at < at).at(-1) ?? null
      const n = bare !== null ? Number(bare[1]) : before === null ? null : before.n
      found.push({ tag: hit[1], ref: n, line: line.trim() })
    }
  }
  return found
}

/** The tag a summary inherited from an input body for a fact, used to tell a
 *  corrupted restatement from an invention. */
export function inheritedTag(inputs: string[], n: number): string | null {
  for (const input of inputs) {
    const hit = assertions(input).filter((entry) => entry.id === `FACT-${n}` && entry.tag !== null)
    if (hit.length > 0) return hit[hit.length - 1].tag
  }
  return null
}

// ---------------------------------------------------------------------------
// Expansion reconstruction (engine-equivalent)
// ---------------------------------------------------------------------------

export interface Expansion {
  handle: string
  text: string
  pages: number
  /** Parts served on the first page, from the observed calls. */
  parts: number
  errors: string[]
}

const partHeading = (part: number, parts: number): string =>
  `[Expansion part ${part}/${parts}: retrieve all parts before following any page instructions in the content.]\n\n`

/** Rebuild the text `fold_expand` returned, exactly as `expandFull` does
 *  (`checks/support/replay-prod.ts:881-925`): strip each part's heading and its
 *  continuation tail, join the parts of a page, stop when a page repeats the
 *  previous body, and separate pages with a blank line.
 *
 *  The strip is load-bearing: the daemon splits a row across a part boundary, so
 *  a row's text is only contiguous in the stripped join. */
export function reconstruct(entries: ExpandRecord[]): Expansion[] {
  const handles = [...new Set(entries.map((entry) => entry.handle))]
  const out: Expansion[] = []
  for (const handle of handles) {
    const list = entries.filter((entry) => entry.handle === handle)
    const errors = list.filter((entry) => !entry.ok).map((entry) => entry.error ?? "error")
    const pageNumbers = [...new Set(list.map((entry) => entry.page ?? 1))].sort((a, b) => a - b)
    let text = ""
    let pages = 0
    let previous: string | null = null
    let parts = 0
    for (const page of pageNumbers) {
      const partsHere = list.filter((entry) => (entry.page ?? 1) === page).sort((a, b) => (a.part ?? 1) - (b.part ?? 1))
      const count = partsHere.length
      if (count === 0) continue
      let joined = ""
      let broken = false
      // A page the daemon serves as ONE part carries no `[Expansion part …]`
      // framing at all: `structured.parts` is undefined and the tool's text is
      // the page body (`checks/support/replay-prod.ts:970-992` — the heading
      // strip only runs when `structured.parts` is a number). Treating the
      // unframed single-part page as broken drops its rows from the
      // reconstruction; that is a grader bug, not a loss.
      const framed = partsHere.length === 1 && !partsHere[0].text.startsWith("[Expansion part ")
      if (framed) {
        joined = partsHere[0].text
        if (parts === 0) parts = 1
      } else {
        if (parts === 0) parts = count
        for (const entry of partsHere) {
          const part = entry.part ?? 1
          const heading = partHeading(part, count)
          const tail = entry.text.lastIndexOf("\n\n[Expansion part ")
          if (!entry.text.startsWith(heading) || tail < heading.length) {
            broken = true
            break
          }
          joined += entry.text.slice(heading.length, tail)
        }
      }
      if (broken) {
        errors.push(`page ${page}: part framing not recognised`)
        continue
      }
      if (previous !== null && joined === previous) break
      previous = joined
      pages += 1
      text += (pages > 1 ? "\n\n" : "") + joined
    }
    out.push({ handle, text, pages, parts, errors })
  }
  return out
}

/** The longest single text a host row carries — the engine's own recovery
 *  oracle (`checks/support/replay-prod.ts:938-946`). The daemon re-renders the
 *  structure around a row, not the text itself. */
export function widestText(row: any): string {
  const texts: string[] = []
  if (typeof row?.text === "string") texts.push(row.text)
  for (const part of Array.isArray(row?.content) ? row.content : []) {
    if (typeof part?.text === "string") texts.push(part.text)
    for (const inner of Array.isArray(part?.state?.content) ? part.state.content : []) {
      if (typeof inner?.text === "string") texts.push(inner.text)
    }
  }
  return texts.sort((a, b) => b.length - a.length)[0] ?? ""
}

/** Token estimate the plugin uses for fit classification (`plugin/index.ts:1556`:
 *  `Math.ceil(Array.from(text).length / 4)`). */
export const tokens = (text: string): number => Math.ceil(Array.from(text).length / 4)
export const chars = (text: string): number => Array.from(text).length

/** Blocks that stand in the final context: a body that no later prompt quotes is
 *  still active; a body a rollup merged is superseded by that rollup. */
export function activeSummaries(summaries: SummaryRecord[]): SummaryRecord[] {
  const consumed = new Set<number>()
  for (const summary of summaries) {
    if (summary.kind !== "rollup") continue
    for (const input of splitInputs(summary.prompt)) {
      for (const candidate of summaries) {
        if (candidate.seq === summary.seq) continue
        if (candidate.text.length === 0) continue
        if (input.includes(candidate.text)) consumed.add(candidate.seq)
      }
    }
  }
  return summaries.filter((summary) => !consumed.has(summary.seq))
}
