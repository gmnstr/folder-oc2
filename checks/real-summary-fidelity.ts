/**
 * Fidelity grader for folder-oc2 summaries.
 *
 * Scores one summary body against the rows the prompt actually rendered: which
 * `FACT-<n>` ids survive, whether the 12-hex build tag written beside an id is
 * the tag the defining row carries, whether anything was invented, whether the
 * section structure the prompt asked for is the structure the body has, and how
 * long the answer is against the ask and the bound.
 *
 * Why this exists: the replay engine and the committed artifacts carry summary
 * metadata only (`plugin/index.ts:1556` — durations and counts, REVIEW-2026-11-13
 * F2), so fact retention had never been scored (`REPLAY-EVIDENCE.md` §8). The
 * capture proxy `checks/real-summary-capture.ts` records the prompt and the body;
 * this file grades them.
 *
 * Determinism: no model call, no daemon, no network. A verdict is a pure function
 * of the capture bytes, so the same capture always grades the same.
 *
 * Negative controls run first, on the captured bodies: a dropped FACT, an invented
 * FACT id, a right-id/wrong-tag pairing and a section-count violation must each be
 * refused by the same code path that passes the untouched body. A grader that
 * cannot tell a degraded summary from a good one is not evidence.
 *
 *   bun checks/real-summary-fidelity.ts [<capture-dir> ...]
 *
 * With no argument, as `verify.sh` runs it, it grades the recorded run in
 * `checks/fixtures/real-summary`.
 *
 * Exit 0 when every control is refused AND every graded summary passes.
 */
import {
  assertions,
  chars,
  factsOfText,
  openRun,
  recordedRun,
  parseBody,
  parsePromptRows,
  parseSource,
  tagMentions,
  tokens,
  type Assertion,
  type Run,
  type SummaryRecord,
} from "./real-summary-retrieval-support.ts"

// ---------------------------------------------------------------------------
// Ground truth
// ---------------------------------------------------------------------------

interface Truth {
  /** Every fact the host rows define, keyed by n. Built from the captured rows. */
  byNumber: Map<number, { tag: string; rowId: string }>
}

function truthOf(rows: { id: string; text: string }[]): Truth {
  const byNumber = new Map<number, { tag: string; rowId: string }>()
  for (const row of rows) for (const fact of factsOfText(row.text, row.id)) byNumber.set(fact.n, { tag: fact.tag, rowId: fact.rowId ?? row.id })
  return { byNumber }
}

/**
 * The truth a prompt itself carries.
 *
 * A capture records source rows separately (`rows.jsonl`), but the prompt
 * renders every source row verbatim under `### <row id> (message)`. A capture
 * that kept bodies and prompts but lost its row log is therefore still gradable,
 * and the tag stays compared against the row text that defined the fact, never
 * against another summary. The row log wins; this fills the gaps.
 */
function truthOfPrompts(summaries: SummaryRecord[]): Truth {
  const byNumber = new Map<number, { tag: string; rowId: string }>()
  for (const summary of summaries) {
    for (const [rowId, text] of parsePromptRows(summary.prompt)) {
      for (const fact of factsOfText(text, rowId)) if (!byNumber.has(fact.n)) byNumber.set(fact.n, { tag: fact.tag, rowId })
    }
  }
  return { byNumber }
}

// ---------------------------------------------------------------------------
// Report shape
// ---------------------------------------------------------------------------

interface TagFault {
  n: number
  expected: string | null
  actual: string
  rowId: string | null
}

interface UnitReport {
  label: string
  /** Facts the unit's own source defines. */
  source: number
  asserted: number
  covered: number[]
  missing: number[]
  /** Ids asserted that no host row defines at all. */
  invented: number[]
  /** Ids a host row defines but this unit's source does not render. */
  outOfScope: number[]
  /** The written tag is another source fact's tag: right-id/wrong-fact pairing. */
  misattributed: TagFault[]
  /** The written tag matches no source fact's tag. */
  tagMismatch: TagFault[]
  /** Asserted with no 12-hex tag at all. */
  tagMissing: number[]
  /** Facts whose tag the body writes only in a bare list, naming no id. */
  unattributed: number[]
  /** 12-hex tags the body claims that no host row defines. */
  foreignTags: Array<{ tag: string; line: string }>
  tokens: number
  ask: number
  bound: number
  /** Tokens of history the unit's header says it replaces (-1 when unstated). */
  replaced: number
}

export interface FidelityReport {
  label: string
  seq: number
  kind: "fold" | "rollup"
  /**
   * `rejected` — a fidelity fault (invented or misattributed fact, wrong tag,
   * missing fact, body over the bound, a log that disagrees). `shape-deviated` —
   * the body answered in a shape the prompt did not ask for (short, headerless,
   * merged, renumbered), which is measured and reported but is not by itself a
   * fidelity failure. `accepted` — neither.
   */
  verdict: "accepted" | "shape-deviated" | "rejected"
  structure: {
    ok: boolean
    declared: number
    found: number
    ordered: boolean
    badHeaders: string[]
    detail: string
    /** Shape deviations, reported separately from fidelity failures. */
    faults: string[]
    /**
     * Whether a section's rows can be paired with the body's section: `headings`
     * when every asked header is present, in order, with the right total;
     * `partial` when some are; `not-recoverable` when none are; `n/a` for an
     * undivided ask. A real model may omit headers — that is reported here, not
     * silently treated as a pass or a crash.
     */
    attribution: "headings" | "partial" | "not-recoverable" | "n/a"
    attributionDetail: string
  }
  length: {
    ask: number
    bound: number
    actualTokens: number
    ratio: number
    direction: "under-ask" | "over-ask" | "over-bound"
    /**
     * The acceptance dimension, stated on its own. The ask is advisory: a body
     * over the ask but under the bound is an overshoot the daemon commits, not a
     * refusal. Reported separately so "1.5× the ask, under the bound" can never be
     * read as an over-ask failure.
     */
    vsBound: "under-bound" | "over-bound"
    /** Sections whose body exceeded their own bound, by index. */
    unitsOverBound: number[]
  }
  /**
   * What the plugin would do with this answer (`plugin/index.ts:1556-1580`: over
   * the bound it is refused, over the ask it is an overshoot, else it fits), and
   * whether the run's own log says the same.
   */
  disposition: {
    computed: "fits" | "over-ask" | "over-bound"
    logged: string | null
    consistent: boolean | null
  }
  fold: UnitReport
  units: UnitReport[]
  ok: boolean
  failures: string[]
  observations: string[]
}

// ---------------------------------------------------------------------------
// Grading one unit
// ---------------------------------------------------------------------------

interface SourceFact {
  n: number
  tag: string
  rowId: string | null
}

function gradeUnit(label: string, text: string, sourceFacts: SourceFact[], truth: Truth, ask: number, bound: number, replaced = -1): UnitReport {
  const written: Assertion[] = assertions(text)
  const sourceNumbers = new Set(sourceFacts.map((fact) => fact.n))
  const covered: number[] = []
  const missing: number[] = []
  const invented: number[] = []
  const outOfScope: number[] = []
  const misattributed: TagFault[] = []
  const tagMismatch: TagFault[] = []
  const tagMissing: number[] = []

  const assertedNumbers = new Set<number>()
  for (const entry of written) {
    assertedNumbers.add(entry.n)
    const truthFact = truth.byNumber.get(entry.n)
    if (truthFact === undefined) {
      invented.push(entry.n)
      continue
    }
    if (!sourceNumbers.has(entry.n)) outOfScope.push(entry.n)
    // Tag pairing is judged by the tag-anchored reader below, which reads the
    // body's own phrasing. The id-first pairing here would misread a body that
    // names an id in a parenthetical (`… `6fc9…` (T50 older block4; later block5
    // lacks FACT-50), `ab42…`, …`), handing that id the tag written after it.
  }

  // Tag-anchored coverage: the phrasing is the model's, the pairing is the claim.
  // A fact is carried when the body writes the tag its defining row carries —
  // `Turn 7: <tag>` and `FACT-7: … is <tag>` say the same thing — and it is
  // misattributed when that tag is only ever written beside another fact's id.
  const mentions = tagMentions(text)
  const truthTags = new Set([...truth.byNumber.values()].map((fact) => fact.tag))
  const tagOwner = new Map<string, number>()
  for (const [n, fact] of truth.byNumber) tagOwner.set(fact.tag, n)
  const unattributed: number[] = []
  const foreignTags: Array<{ tag: string; line: string }> = []
  const faultKeys = new Set<string>()
  const pushMisattribution = (fault: TagFault) => {
    const key = `${fault.n}:${fault.actual}`
    if (faultKeys.has(key)) return
    faultKeys.add(key)
    misattributed.push(fault)
  }
  for (const mention of mentions) {
    if (!truthTags.has(mention.tag)) {
      // A 12-hex token that is no host fact's tag is either a body quoting
      // something else or a tag the model made up. Only a tag claimed on a line
      // that also names a fact is the latter.
      if (mention.ref !== null || /\btags?\b/i.test(mention.line)) foreignTags.push({ tag: mention.tag, line: mention.line })
      continue
    }
    // Right tag, wrong fact: the tag is a host fact's, but the id on its line is
    // another fact's. This is the pairing defect, and it is a fidelity failure
    // even when every tag in the body exists in some row.
    const owner = tagOwner.get(mention.tag)
    if (mention.ref !== null && owner !== undefined && mention.ref !== owner) {
      const claimed = truth.byNumber.get(mention.ref)
      pushMisattribution({ n: mention.ref, expected: claimed?.tag ?? null, actual: mention.tag, rowId: claimed?.rowId ?? null })
    }
  }
  for (const fact of sourceFacts) {
    const hits = mentions.filter((mention) => mention.tag === fact.tag)
    if (hits.length === 0) {
      missing.push(fact.n)
      continue
    }
    const named = hits.filter((hit) => hit.ref === null || hit.ref === fact.n)
    if (named.length > 0) {
      covered.push(fact.n)
      if (named.every((hit) => hit.ref === null)) unattributed.push(fact.n)
      continue
    }
    // Every mention sits beside a different fact's id: right tag, wrong fact.
    misattributed.push({ n: fact.n, expected: fact.tag, actual: hits[0].tag, rowId: truth.byNumber.get(fact.n)?.rowId ?? null })
  }
  for (const n of assertedNumbers) {
    if (!sourceNumbers.has(n)) continue
    const fact = truth.byNumber.get(n)
    if (fact !== undefined && !mentions.some((mention) => mention.tag === fact.tag)) tagMissing.push(n)
  }

  return {
    label,
    source: sourceFacts.length,
    asserted: written.length,
    covered: [...new Set(covered)].sort((a, b) => a - b),
    missing: [...new Set(missing)].sort((a, b) => a - b),
    invented: [...new Set(invented)].sort((a, b) => a - b),
    outOfScope: [...new Set(outOfScope)].sort((a, b) => a - b),
    misattributed: [...new Map(misattributed.map((fault) => [`${fault.n}:${fault.actual}`, fault])).values()],
    tagMismatch,
    tagMissing: [...new Set(tagMissing)].sort((a, b) => a - b),
    unattributed: [...new Set(unattributed)].sort((a, b) => a - b),
    foreignTags,
    tokens: tokens(text),
    ask,
    bound,
    replaced,
  }
}

/** Facts a prompt's rendered rows define. The prompt is the authority for what
 *  the summariser was shown. */
function sourceFactsOf(prompt: string, ids: string[]): SourceFact[] {
  const rendered = parsePromptRows(prompt)
  const out: SourceFact[] = []
  for (const id of ids) {
    const text = rendered.get(id)
    if (text === undefined) continue
    for (const fact of factsOfText(text, id)) out.push({ n: fact.n, tag: fact.tag, rowId: id })
  }
  return out
}

// ---------------------------------------------------------------------------
// Grading one summary
// ---------------------------------------------------------------------------

export interface LoggedSummary {
  mode?: string
  sections?: number
  answered?: number
  outChars?: number
}

export function gradeSummary(
  summary: SummaryRecord,
  truth: Truth,
  label = `summary-${summary.seq}`,
  logged?: LoggedSummary,
): FidelityReport {
  const source = parseSource(summary.prompt, summary.kind)
  const body = parseBody(summary.text)
  const failures: string[] = []
  const structureFaults: string[] = []
  const observations: string[] = []

  // Structure: the asked shape is what the daemon accepts; a real model may answer
  // in another shape. That is measured here and reported as a verdict of its own,
  // never folded into the fidelity failures — a short or headerless body still has
  // facts and tags that must be graded.
  const declared = source.declaredSections
  let found = 0
  let ordered = true
  if (declared === 0) {
    found = body.sectioned ? body.units.length : 0
    if (body.sectioned) structureFaults.push(`structure: body carries ${body.units.length} section header(s) but the prompt asked for one undivided summary`)
  } else {
    found = body.units.length
    for (let at = 0; at < body.units.length; at += 1) {
      const unit = body.units[at]
      if (unit.index !== at + 1 || unit.total !== declared) ordered = false
    }
    if (found !== declared) structureFaults.push(`structure: prompt asked ${declared} section(s), body has ${found}`)
    else if (!ordered) structureFaults.push(`structure: section headers out of order or carrying the wrong total`)
    for (const header of body.badHeaders) structureFaults.push(`structure: unreadable header \`${header}\``)
  }

  // Fold-level facts. A fold renders its own rows, so the prompt's rows are the
  // source. A rollup renders earlier bodies instead, and a real model writes
  // those as `Turn 7: <tag>`, so the source set is read with the same tag-anchored
  // reader the grading uses: a tag that is a host fact's, beside that fact's own
  // id (or beside no id at all).
  const foldSource: SourceFact[] =
    summary.kind === "rollup"
      ? (() => {
          const owner = new Map<string, number>()
          for (const [n, fact] of truth.byNumber) owner.set(fact.tag, n)
          const seen = new Map<number, SourceFact>()
          for (const input of source.units[0]?.inputs ?? []) {
            for (const mention of tagMentions(input)) {
              const n = owner.get(mention.tag)
              if (n === undefined) continue
              if (mention.ref !== null && mention.ref !== n) continue
              const fact = truth.byNumber.get(n)
              if (fact !== undefined && !seen.has(n)) seen.set(n, { n, tag: fact.tag, rowId: fact.rowId })
            }
          }
          return [...seen.values()].sort((a, b) => a.n - b.n)
        })()
      : sourceFactsOf(summary.prompt, source.rows)

  const fold = gradeUnit("fold", summary.text, foldSource, truth, source.ask, source.bound, source.replaced)
  if (fold.invented.length > 0) failures.push(`fidelity: invented FACT id(s) no host row defines: ${fold.invented.map((n) => `FACT-${n}`).join(", ")}`)
  for (const fault of fold.misattributed) failures.push(`fidelity: FACT-${fault.n} carries FACT tag ${fault.actual}, which belongs to another source fact (expected ${fault.expected ?? "?"} from ${fault.rowId ?? "?"})`)
  for (const fault of fold.tagMismatch) failures.push(`fidelity: FACT-${fault.n} tag ${fault.actual} is not the row's tag ${fault.expected ?? "?"} (${fault.rowId ?? "?"})`)
  if (fold.tagMissing.length > 0) failures.push(`fidelity: FACT id(s) asserted with no build tag: ${fold.tagMissing.map((n) => `FACT-${n}`).join(", ")}`)
  for (const foreign of fold.foreignTags) failures.push(`fidelity: build tag ${foreign.tag} matches no host row's tag, written as: ${foreign.line}`)
  if (fold.unattributed.length > 0) observations.push(`attribution: ${fold.unattributed.length} fact tag(s) appear only in a bare list, naming no id: ${fold.unattributed.map((n) => `FACT-${n}`).join(", ")}`)
  if (fold.missing.length > 0)
    failures.push(
      `coverage: ${fold.missing.length}/${fold.source} fact(s) the prompt rendered are absent from the body: ${fold.missing.map((n) => `FACT-${n}`).join(", ")}`,
    )
  if (fold.outOfScope.length > 0)
    observations.push(
      summary.kind === "rollup"
        ? `scope: ${fold.outOfScope.length} fact(s) asserted outside the earlier summaries this rollup was given: ${fold.outOfScope.map((n) => `FACT-${n}`).join(", ")}`
        : `scope: ${fold.outOfScope.length} fact(s) asserted outside the rows this fold's prompt rendered: ${fold.outOfScope.map((n) => `FACT-${n}`).join(", ")}`,
    )

  // Length: the bound is the refusal threshold; the ask is only a target.
  const bound = summary.kind === "rollup" ? source.bound : source.bound
  const direction: FidelityReport["length"]["direction"] =
    fold.tokens > bound ? "over-bound" : fold.tokens > source.ask ? "over-ask" : "under-ask"
  if (direction === "over-bound") failures.push(`length: body ${fold.tokens} tokens over the ${bound}-token bound`)

  // Per-unit facts: a section is graded against the rows its own header covers.
  const units: UnitReport[] =
    declared > 0
      ? body.units.map((unit) => {
          const wanted = source.units.find((entry) => entry.index === unit.index)
          const sourceFacts = wanted === undefined ? [] : sourceFactsOf(summary.prompt, wanted.rows)
          const report = gradeUnit(`section-${unit.index}`, unit.text, sourceFacts, truth, wanted?.ask ?? -1, wanted?.bound ?? -1, wanted?.replaced ?? -1)
          return report
        })
      : []
  // Placement is reported, not failed: a summariser may name a fact in a section
  // other than the one that rendered it. The fold-level check above is the hard one.
  const misplaced = units.reduce((sum, unit) => sum + unit.outOfScope.length, 0)
  if (misplaced > 0) observations.push(`placement: ${misplaced} fact mention(s) sit in a section that did not render them (fold-level coverage unaffected)`)

  // Whether a body section can be paired with the rows the prompt rendered under
  // that index — a real model may omit, merge or renumber them.
  let attribution: FidelityReport["structure"]["attribution"] = "n/a"
  let attributionDetail = "undivided ask: no section attribution to recover"
  if (declared > 0) {
    const identifiable = body.units.filter((unit, at) => unit.index === at + 1 && unit.total === declared).length
    if (body.units.length === 0) {
      attribution = "not-recoverable"
      attributionDetail = `a ${declared}-section answer carries no section header`
    } else if (identifiable === declared) {
      attribution = "headings"
      attributionDetail = `${declared} of ${declared} section(s) identifiable from their headers`
    } else if (identifiable > 0) {
      attribution = "partial"
      attributionDetail = `${identifiable} of ${declared} section(s) identifiable; body carries ${body.units.length} header(s)`
    } else {
      attribution = "not-recoverable"
      attributionDetail = `none of the ${body.units.length} header(s) match the asked indices and total`
    }
    // Attribution is printed once by printReport; not repeated as an observation.
  }

  // The per-unit bound is the acceptance threshold for that section: a section
  // past it is refused by the daemon, so a body carrying one is a length
  // failure even when the fold-level bound still holds.
  if (attribution !== "not-recoverable") {
    for (const unit of units) {
      if (unit.bound > 0 && unit.tokens > unit.bound)
        failures.push(`length: section ${unit.label.replace("section-", "")} body ${unit.tokens} tokens over the unit's ${unit.bound}-token bound`)
    }
  }

  // What the plugin does with this answer, and whether the run's log agrees.
  const computed: FidelityReport["disposition"]["computed"] =
    fold.tokens > bound ? "over-bound" : fold.tokens > source.ask ? "over-ask" : "fits"
  const loggedMode = typeof logged?.mode === "string" ? logged.mode : null
  // `mode` is the producer's word, not one vocabulary: the stub summariser logs
  // its disposition (`ok`, `overshoot`, `oversize`), while a real arm logs which
  // summariser ran (`real`, `real-throw`). Only a disposition word can be
  // compared with the tokens in the body; anything else is reported, not judged.
  const DISPOSITION_MODES = new Set(["ok", "overshoot", "over-ask", "oversize", "over-bound", "refused"])
  const comparable = loggedMode !== null && DISPOSITION_MODES.has(loggedMode)
  const consistent = comparable ? (computed === "over-bound") === (loggedMode === "oversize" || loggedMode === "over-bound" || loggedMode === "refused") : null
  if (consistent === false)
    failures.push(`disposition: the run logged mode ${JSON.stringify(loggedMode)} but this body is ${computed} (${fold.tokens} tokens against ask ${source.ask}, bound ${bound})`)
  if (loggedMode !== null && !comparable) observations.push(`disposition: the run logs mode ${JSON.stringify(loggedMode)}, which names the summariser rather than the daemon's verdict (body is ${computed}) — not cross-checked`)

  return {
    label,
    seq: summary.seq,
    kind: summary.kind,
    verdict: failures.length > 0 ? "rejected" : structureFaults.length > 0 || (attribution !== "n/a" && attribution !== "headings") ? "shape-deviated" : "accepted",
    structure: {
      ok: structureFaults.length === 0,
      declared,
      found,
      ordered,
      badHeaders: body.badHeaders,
      detail: declared === 0 ? `undivided body, ${body.units.length} section header(s)` : `${found} of ${declared} section(s)${ordered ? ", in order" : ", out of order"}`,
      attribution,
      attributionDetail,
      faults: structureFaults,
    },
    length: {
      ask: source.ask,
      bound,
      actualTokens: fold.tokens,
      ratio: source.ask > 0 ? Number((fold.tokens / source.ask).toFixed(3)) : 0,
      direction,
      vsBound: direction === "over-bound" ? "over-bound" : "under-bound",
      unitsOverBound: units.filter((unit) => unit.bound > 0 && unit.tokens > unit.bound).map((unit) => Number(unit.label.replace("section-", ""))),
    },
    disposition: { computed, logged: loggedMode, consistent },
    fold,
    units,
    ok: failures.length === 0,
    failures,
    observations,
  }
}

// ---------------------------------------------------------------------------
// Negative controls
// ---------------------------------------------------------------------------

interface Control {
  name: string
  /** True when the grader refused the degraded body for the intended reason. */
  refused: boolean
  detail: string
}

/** Flip one sectioned body through the four degradations the dispatch names. */
export function controls(sample: SummaryRecord, truth: Truth): Control[] {
  const good = gradeSummary(sample, truth, "control-good")
  const out: Control[] = []
  out.push({ name: "good body passes", refused: good.ok, detail: good.ok ? "no failure" : good.failures.join("; ") })

  // (1) A dropped FACT: remove every line that carries the victim's tag, in
  // whatever phrasing the body chose (`FACT-7: … is <tag>` or `Turn 7: <tag>`).
  const victim = good.fold.covered[0]
  const victimTag = truth.byNumber.get(victim)?.tag ?? null
  const dropped = sample.text
    .split("\n")
    .filter((line) => {
      if (victimTag !== null && line.includes(victimTag)) return false
      const refsVictim = new RegExp(`(?:FACT-|\\bT)${victim}\\b|[Tt]urn\\s+${victim}\\b`).test(line)
      return !(refsVictim && /[0-9a-f]{12}/.test(line))
    })
    .join("\n")
  const droppedReport = gradeSummary({ ...sample, text: dropped }, truth, "control-dropped")
  out.push({
    name: `dropped FACT-${victim} is flagged`,
    refused: !droppedReport.ok && droppedReport.fold.missing.includes(victim),
    detail: droppedReport.fold.missing.includes(victim) ? `missing includes FACT-${victim}` : `missing = ${droppedReport.fold.missing.join(",")}`,
  })

  // (2) An invented FACT id.
  const invented = `${sample.text}\n- FACT-9999: the build tag for turn 9999 is deadbeefcafe`
  const inventedReport = gradeSummary({ ...sample, text: invented }, truth, "control-invented")
  out.push({
    name: "invented FACT-9999 is flagged",
    refused: !inventedReport.ok && inventedReport.fold.invented.includes(9999),
    detail: inventedReport.fold.invented.includes(9999) ? "invented includes FACT-9999" : `invented = ${inventedReport.fold.invented.join(",")}`,
  })

  // (3) A right-id/wrong-tag pairing: give one fact another fact's tag. What the
  // degradation looks like depends on the body's own shape. A body that pairs every
  // tag with a FACT id pushes the swapped tag beside another fact's id and reports
  // `misattributed`. A body that names facts by tag alone has no id to collide with:
  // the victim's tag becomes the donor's and the victim simply stops being mentioned,
  // so it lands in `missing`. Assert the degradation the body can express, and
  // separately construct the id-carrying shape below so a genuine wrong-id pairing is
  // still proven to be caught rather than asserted.
  const donor = good.fold.covered.find((n) => n !== victim)
  const donorTag = donor === undefined ? null : truth.byNumber.get(donor)?.tag ?? null
  let swapped = sample.text
  if (donorTag !== null && victimTag !== null) swapped = swapped.split(victimTag).join(donorTag)
  const swappedReport = gradeSummary({ ...sample, text: swapped }, truth, "control-swapped")
  const victimMentions = victimTag === null ? [] : tagMentions(sample.text).filter((mention) => mention.tag === victimTag)
  const victimIsBare = victimMentions.length > 0 && victimMentions.every((mention) => mention.ref === null)
  const caught = swappedReport.fold.misattributed.length > 0 || swappedReport.fold.tagMismatch.length > 0
  const caughtAsMissing = victimIsBare && swappedReport.fold.missing.includes(victim)
  out.push({
    name: "right-id/wrong-tag pairing is flagged",
    refused: !swappedReport.ok && (caught || caughtAsMissing),
    detail: caught
      ? `flagged FACT-${(swappedReport.fold.misattributed[0] ?? swappedReport.fold.tagMismatch[0]).n} with tag ${(swappedReport.fold.misattributed[0] ?? swappedReport.fold.tagMismatch[0]).actual}`
      : caughtAsMissing
        ? `flagged as missing FACT-${String(victim)}: a body naming facts by tag alone loses the victim's tag when it is swapped for the donor's`
        : "not flagged",
  })

  // (3b) The same mispairing in the shape that carries ids: the victim's own tag
  // asserted under the donor's FACT id. This must be caught as `misattributed` —
  // no `missing` fallback here, so the swap's leniency above cannot mask a real one.
  if (donor !== undefined && victimTag !== null) {
    const paired = `${sample.text}\n- FACT-${donor}: ${victimTag}`
    const pairedReport = gradeSummary({ ...sample, text: paired }, truth, "control-paired")
    const misattributedVictim = pairedReport.fold.misattributed.find((failure) => failure.n === donor && failure.actual === victimTag)
    out.push({
      name: `wrong-id pairing is flagged as misattributed (FACT-${donor} carrying FACT-${victim}'s tag)`,
      refused: !pairedReport.ok && misattributedVictim !== undefined,
      detail:
        misattributedVictim === undefined
          ? `not flagged; misattributed = ${pairedReport.fold.misattributed.map((failure) => `FACT-${failure.n}:${failure.actual}`).join(",") || "none"}`
          : `flagged FACT-${misattributedVictim.n} with tag ${misattributedVictim.actual}`,
    })
  }

  // (4) A section-count violation: drop one section header.
  if (good.structure.declared > 1) {
    const headers = [...sample.text.matchAll(/^=== section \d+ of \d+ ===$/gm)]
    const last = headers[headers.length - 1]
    const cut = sample.text.slice(0, last.index ?? sample.text.length) + sample.text.slice((last.index ?? 0) + last[0].length)
    const cutReport = gradeSummary({ ...sample, text: cut }, truth, "control-sections")
    out.push({
      name: `dropped section header is flagged (${good.structure.declared} asked)`,
      refused: cutReport.verdict === "shape-deviated" && !cutReport.structure.ok,
      detail: cutReport.structure.detail,
    })
  } else {
    // Undivided arm: the violation is an extra section header.
    const extra = `=== section 1 of 1 ===\n${sample.text}`
    const extraReport = gradeSummary({ ...sample, text: extra }, truth, "control-sections")
    out.push({
      name: "extra section header on an undivided ask is flagged",
      refused: extraReport.verdict === "shape-deviated" && !extraReport.structure.ok,
      detail: extraReport.structure.detail,
    })
  }

  // (5) Length: a body past the refusal bound is flagged, and so is a log line
  // that claims such an answer was accepted.
  const filler = "- a line repeated to grow the body beyond the bound.\n"
  const padded = sample.text + `\n${filler.repeat(Math.ceil((good.length.bound * 4) / filler.length) + 8)}`
  const paddedReport = gradeSummary({ ...sample, text: padded }, truth, "control-oversize")
  out.push({
    name: `body past the ${good.length.bound}-token bound is flagged`,
    refused: paddedReport.length.direction === "over-bound" && paddedReport.failures.some((failure) => failure.startsWith("length:")),
    detail: `${paddedReport.length.actualTokens} tokens, ${paddedReport.length.direction}`,
  })
  const claimedFits: LoggedSummary = { mode: "ok" }
  const claimedReport = gradeSummary({ ...sample, text: padded }, truth, "control-oversize-logged", claimedFits)
  out.push({
    name: "an over-bound body the run logged as accepted is flagged",
    refused: claimedReport.disposition.consistent === false && claimedReport.failures.some((failure) => failure.startsWith("disposition:")),
    detail: claimedReport.disposition.consistent === false ? `computed ${claimedReport.disposition.computed}, logged ${claimedReport.disposition.logged}` : "agreed",
  })

  // (5b) Over the advisory ask but under the acceptance bound: the daemon commits
  // such an answer, so this must read as an overshoot — never as a failure. Built
  // on a synthetic undivided prompt so no per-section bound can muddy the result.
  const known = [...truth.byNumber.entries()].find(([n, meta]) => sample.text.includes(`FACT-${n}`) || sample.text.includes(meta.tag))
  if (known !== undefined) {
    const [fact, meta] = known
    const ask = good.length.ask > 0 ? good.length.ask : 4000
    const bound = ask * 5
    const line = `- FACT-${fact}: the build tag for turn ${fact} is ${meta.tag}\n`
    const padLine = "- a line added to push the body past the ask while staying inside the bound.\n"
    const surplus = Math.ceil(((ask + 2000) * 4 - line.length) / padLine.length)
    const overshoot = {
      seq: 9001,
      kind: "fold" as const,
      prompt: `Write at most ${ask} tokens in all: this fold stands for ${ask * 2} tokens of history, and a summary longer than ${bound} tokens is refused, leaving the rows as they are.\n\n### ${meta.rowId ?? "msg_00001u"} (message)\n${line}`,
      text: line + padLine.repeat(surplus),
    }
    const overshootReport = gradeSummary(overshoot, truth, "control-over-ask")
    out.push({
      name: `a body over the ${ask}-token ask but under the ${bound}-token bound is reported as an overshoot, not a failure`,
      refused:
        overshootReport.ok &&
        overshootReport.verdict === "accepted" &&
        overshootReport.length.direction === "over-ask" &&
        overshootReport.length.vsBound === "under-bound",
      detail: `${overshootReport.length.actualTokens} tokens, ${overshootReport.length.ratio}× the ask, ${overshootReport.length.vsBound} at ${bound}, ${overshootReport.verdict}`,
    })
  }

  // (6) A refusal-shaped answer: nothing to attribute, and it must be reported
  // as such rather than crash or pass.
  const emptyReport = gradeSummary({ ...sample, text: "" }, truth, "control-empty")
  out.push({
    name: "an empty (refused) body is flagged, not a crash",
    refused: !emptyReport.ok && emptyReport.structure.attribution === (good.structure.declared > 1 ? "not-recoverable" : "n/a"),
    detail: emptyReport.failures[0] ?? "no failure",
  })

  // (7) A sectioned answer whose headers were dropped: the sections cannot be
  // attributed to the rows they cover, and that is reported, not assumed.
  if (good.structure.declared > 1) {
    const bare = sample.text.replace(/^=== section \d+ of \d+ ===\n?/gm, "")
    const bareReport = gradeSummary({ ...sample, text: bare }, truth, "control-attribution")
    out.push({
      name: `a ${good.structure.declared}-section answer with no header is flagged as unattributable`,
      refused: bareReport.verdict === "shape-deviated" && !bareReport.structure.ok && bareReport.structure.attribution === "not-recoverable",
      detail: `${bareReport.structure.attribution} — ${bareReport.structure.attributionDetail}`,
    })
  }

  // (8) A section past its OWN bound: the fold-level bound can still hold while
  // one section overruns the bound its header states.
  const overUnit = good.units.find((unit) => unit.bound > 0)
  if (overUnit !== undefined) {
    const grow = "- a line repeated to push this section past its own bound.\n"
    const huge = sample.text.replace(
      new RegExp(`(=== section ${overUnit.label.replace("section-", "")} of \\d+ ===\\n)`),
      `$1\n${grow.repeat(Math.ceil((overUnit.bound * 4) / grow.length) + 8)}`,
    )
    const hugeReport = gradeSummary({ ...sample, text: huge }, truth, "control-section-bound")
    out.push({
      name: `a section past its ${overUnit.bound}-token unit bound is flagged`,
      refused: hugeReport.length.direction !== "over-bound" && hugeReport.failures.some((failure) => failure.startsWith(`length: section ${overUnit.label.replace("section-", "")}`)),
      detail: hugeReport.failures.find((failure) => failure.startsWith("length: section")) ?? `fold stayed ${hugeReport.length.direction}`,
    })
  }

  return out
}

// ---------------------------------------------------------------------------
// Metadata-only grading (a run directory without a capture)
// ---------------------------------------------------------------------------

/**
 * What the run's own log already fixes: the ask, the bound, the body size in
 * characters and the section bookkeeping. Bodies and rows are not in this file —
 * a summary's text never reaches a log line (`plugin/index.ts:1556`) — so this
 * path scores length and the daemon's own outcome, and says plainly that the
 * fact, tag and placement surfaces were not graded.
 */
export interface MetadataReport {
  label: string
  kind: string
  ask: number
  bound: number
  bodyTokens: number
  ratio: number
  direction: "under-ask" | "over-ask" | "over-bound"
  sectionsAsked: number
  answered: number
  mode: string
  failures: string[]
  notes: string[]
  ok: boolean
}

export function gradeMetadata(entry: any, label: string): MetadataReport {
  const ask = Number(entry.target ?? 0)
  const bound = Number(entry.bound ?? 0)
  const outChars = Number(entry.outChars ?? 0)
  const bodyTokens = Math.ceil(outChars / 4)
  const direction: MetadataReport["direction"] = bound > 0 && bodyTokens > bound ? "over-bound" : ask > 0 && bodyTokens > ask ? "over-ask" : "under-ask"
  const sectionsAsked = Number(entry.sections ?? 0)
  const answered = Number(entry.answered ?? 0)
  const mode = String(entry.mode ?? "unknown")
  const failures: string[] = []
  const notes: string[] = []
  if (direction === "over-bound") failures.push(`length: logged body ${bodyTokens} tokens exceeds the ${bound}-token bound, yet mode is ${JSON.stringify(mode)}`)
  if (sectionsAsked > 0 && answered !== sectionsAsked) failures.push(`structure: ${answered} of ${sectionsAsked} section(s) answered (mode ${JSON.stringify(mode)})`)
  if (mode !== "ok" && direction !== "over-bound") notes.push(`the daemon did not commit this answer (mode ${JSON.stringify(mode)}) although it fits the bound`)
  if (bound > 0 && ask > 0) notes.push(`${bodyTokens} tokens against the ${ask}-token ask, ${direction} (bound ${bound})`)
  return { label, kind: String(entry.kind ?? "?"), ask, bound, bodyTokens, ratio: ask > 0 ? Number((bodyTokens / ask).toFixed(3)) : 0, direction, sectionsAsked, answered, mode, failures, notes, ok: failures.length === 0 }
}

function printMetadata(report: MetadataReport): void {
  const structure = report.sectionsAsked === 0 ? `${report.answered} undivided answer(s)` : `${report.answered}/${report.sectionsAsked} section(s) answered`
  console.log(
    `${report.ok ? "ok  " : "FAIL"} ${report.label} ${report.kind}: ${report.bodyTokens} tokens (${report.ratio}× the ${report.ask}-token ask, bound ${report.bound}, ${report.direction}); ${structure}, mode ${report.mode}`,
  )
  for (const note of report.notes) console.log(`     note ${note}`)
  for (const failure of report.failures) console.log(`     ${failure}`)
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function printReport(report: FidelityReport): void {
  const mark = report.verdict === "rejected" ? "FAIL" : report.verdict === "shape-deviated" ? "dev " : "ok  "
  console.log(
    `${mark} ${report.label} #${report.seq} ${report.kind}: ${report.verdict}; ${report.structure.detail}; ${report.fold.covered.length}/${report.fold.source} fact(s), ` +
      `${report.length.actualTokens} tokens (${report.length.ratio}× the ${report.length.ask}-token ask, ${report.length.vsBound} at ${report.length.bound})`,
  )
  for (const unit of report.units) {
    const replaced = unit.replaced > 0 ? `${unit.replaced} token(s) of history` : "no stated replacement"
    const ask = unit.ask > 0 ? `ask ${unit.ask}` : "ask unstated"
    const bound = unit.bound > 0 ? `bound ${unit.bound}` : "bound unstated"
    console.log(`     section #${unit.label.replace("section-", "")}: ${unit.covered.length}/${unit.source} fact(s), ${unit.tokens} tokens for ${replaced} (${ask}, ${bound})`)
  }
  console.log(`     note attribution: ${report.structure.attribution} — ${report.structure.attributionDetail}`)
  for (const fault of report.structure.faults) console.log(`     ${fault}`)
  if (report.length.unitsOverBound.length > 0 || report.structure.attribution !== "headings") failuresHint(report)
  for (const observation of report.observations) console.log(`     note ${observation}`)
  for (const failure of report.failures) console.log(`     ${failure}`)
}

/** Placeholder kept trivial: the per-report notes above are the report; there is
 *  nothing extra to print when a body is over a unit bound or lacks headers. */
function failuresHint(_report: FidelityReport): void {}


/** The run's own log entry for a captured body, or undefined. The capture and
 *  the artifact's summaries.jsonl are both written in call order, but pairing
 *  is checked (kind, and the logged character count) so a filtered or reordered
 *  capture cannot silently borrow another call's disposition. */
function loggedFor(entries: any[], summary: SummaryRecord, at: number): LoggedSummary | undefined {
  const size = chars(summary.text)
  const kind = String(summary.kind)
  const aligned = entries[at]
  const exact =
    aligned !== undefined && String(aligned?.kind ?? "") === kind && Number(aligned?.outChars ?? -1) === size
      ? aligned
      : entries.find((entry) => String(entry?.kind ?? "") === kind && Number(entry?.outChars ?? -1) === size)
  if (exact === undefined) return undefined
  return {
    mode: exact.mode === undefined || exact.mode === null ? undefined : String(exact.mode),
    sections: Number(exact.sections ?? 0),
    answered: Number(exact.answered ?? 0),
    outChars: Number(exact.outChars ?? 0),
  }
}

/**
 * Answers the run itself says it threw away, keyed by body `seq`.
 *
 * Why this is not optional: the daemon abandons a fold when the summariser is
 * slow and then keeps the answer that arrives afterwards out of the state — its
 * log says so per fold hash. A body like that is a real model output, but it is
 * not part of the run: counting it can only add a failure (or a fact) the arm
 * never committed. s2 has exactly this shape — one rollup re-offered four times,
 * three answers arriving after abandonment, one committed — and without this
 * guard the discarded one's 3378 tokens over a 3301 bound reads as an arm
 * failure. The pairing walks `records.jsonl` in order and consumes the run log's
 * own `summaries` counts, so a body is only called discarded when the record for
 * its invocation logged a discard and its size is not the size that committed.
 */
function discardedAnswers(run: Run, bodies: SummaryRecord[]): Map<number, string> {
  const out = new Map<number, string>()
  if (run.records.length === 0 || run.summaries.length !== bodies.length) return out
  let at = 0
  for (const record of run.records) {
    const calls = Number(record?.summaries ?? 0)
    if (!Number.isFinite(calls) || calls <= 0) continue
    const logs: string[] = Array.isArray(record.logs) ? record.logs : []
    if (!logs.some((line) => /the answer was discarded/.test(line))) {
      at += calls
      continue
    }
    const committed = new Set<number>()
    for (const line of logs) {
      const hit = /the summary model answered in [\d]+ ms with ([\d]+) chars/.exec(line)
      if (hit !== null) committed.add(Number(hit[1]))
    }
    for (let k = 0; k < calls && at + k < bodies.length; k += 1) {
      const body = bodies[at + k]
      if (committed.has(chars(body.text))) continue
      out.set(body.seq, `the run logged this answer as discarded at invocation ${String(record.invocation)} (the model answered after the fold was abandoned), so it never entered the state`)
    }
    at += calls
  }
  return out
}

/** Per-call provider usage from `calls.jsonl`, printed under the arm it belongs to.
 *
 *  Why here: the arm's cost and the arm's fidelity are one claim — a summary that
 *  carries the facts at a tenth of the tokens is the point, and a summary that
 *  carries them by burning 33 K prompt tokens per call has not saved anything.
 *  Reporting only: a run without `calls.jsonl` prints a note and grades normally. */
function printUsage(run: Run): void {
  if (run.calls.length === 0) {
    console.log("## usage — no calls.jsonl beside this run (provider usage not logged); fidelity above is unaffected")
    return
  }
  console.log("## usage (calls.jsonl)")
  console.log("  call kind    stream  bodyTok  promptTok  complTok  reasonTok  cachedTok  latencyMs  costUsd")
  let prompt = 0
  let completion = 0
  let reasoning = 0
  let cached = 0
  let latency = 0
  let cost = 0
  for (const [at, call] of run.calls.entries()) {
    const usage = call?.usage ?? {}
    const promptTokens = Number(usage.promptTokens ?? 0)
    const completionTokens = Number(usage.completionTokens ?? 0)
    const reasoningTokens = Number(usage.reasoningTokens ?? 0)
    const cachedTokens = Number(usage.cachedTokens ?? 0)
    const ms = Number(call?.latencyMs ?? 0)
    const usd = Number(call?.costUsd ?? 0)
    prompt += promptTokens
    completion += completionTokens
    reasoning += reasoningTokens
    cached += cachedTokens
    latency += ms
    cost += usd
    console.log(
      `  ${String(call?.invocation ?? call?.seq ?? at + 1).padStart(4)} ${String(call?.kind ?? "?").padEnd(7)} ${String(call?.stream ?? "-").padStart(6)} ` +
        `${String(call?.bodyTokens ?? 0).padStart(8)} ${String(promptTokens).padStart(10)} ${String(completionTokens).padStart(9)} ` +
        `${String(reasoningTokens).padStart(10)} ${String(cachedTokens).padStart(10)} ${String(ms).padStart(10)} ${usd.toFixed(6).padStart(9)}`,
    )
  }
  const share = prompt > 0 ? Math.round((cached / prompt) * 100) : 0
  console.log(
    `  ${String(run.calls.length).padStart(4)} call(s)         totals: ${String(completion).padStart(9)} completion, ${String(reasoning).padStart(9)} reasoning, ` +
      `${String(cached).padStart(10)} cached of ${String(prompt).padStart(10)} prompt (${String(share)} % cached), ${String(latency).padStart(9)} ms, $${cost.toFixed(6)}`,
  )
}

function main(): void {
  const dirs = process.argv.slice(2).filter((arg) => !arg.startsWith("--"))
  if (dirs.length === 0) dirs.push(recordedRun())
  let failures = 0
  let bodyGraded = 0
  let metadataOnly = 0
  for (const dir of dirs) {
    const run: Run = openRun(dir)
    console.log(`# ${dir}${run.summary === null ? "" : ` (run pass: ${String(run.summary.pass)}, tag: ${String(run.summary.tag)})`}`)

    const bodies = run.capture?.summaries.filter((summary) => typeof summary.text === "string" && summary.text.length > 0) ?? []
    if (run.capture === null || bodies.length === 0) {
      metadataOnly += 1
      console.log(`## UNGRADED bodies — ${run.captureMiss ?? "the capture carries no summary body text"}`)
      console.log("   facts, tags, inventions and section headers cannot be scored without a captured body;")
      console.log("   the run's own summaries.jsonl is graded below, and the body surfaces are reported, not assumed.")
      if (run.summaries.length === 0) {
        console.log("FAIL no summaries.jsonl and no capture — nothing gradable")
        failures += 1
        continue
      }
      console.log("## metadata")
      run.summaries.forEach((entry: any, at: number) => {
        const report = gradeMetadata(entry, `#${String(entry.invocation ?? at + 1)}`)
        printMetadata(report)
        if (!report.ok) failures += 1
      })
      printUsage(run)
      continue
    }

    // An answer the run itself threw away is not state: grading it would let a
    // body the daemon never kept fail the arm, and would add facts the arm never
    // committed to its denominators.
    const discarded = run.records.length > 0 ? discardedAnswers(run, bodies) : new Map<number, string>()
    if (discarded.size > 0) {
      console.log("## discarded answers — logged by the run as arriving after its fold was abandoned; not state, so not graded")
      for (const summary of bodies) {
        const reason = discarded.get(summary.seq)
        if (reason === undefined) continue
        console.log(`   #${summary.seq} ${summary.kind}: ${chars(summary.text)} chars — ${reason}`)
      }
    }
    const graded = bodies.filter((summary) => !discarded.has(summary.seq))

    bodyGraded += 1
    const capture = run.capture
    const truth = capture.rows.length > 0 ? truthOf(capture.rows) : truthOfPrompts(graded)
    // A capture can carry the bodies without `rows.jsonl` (a proxy variant, or a
    // real arm whose context hook never rendered a row). The prompt renders the
    // rows it summarised verbatim, so the ground truth is still row text — the
    // defining row, never another summary — and tag exactness stays checkable.
    for (const summary of graded) {
      for (const [id, text] of parsePromptRows(summary.prompt)) {
        for (const fact of factsOfText(text, id)) {
          if (!truth.byNumber.has(fact.n)) truth.byNumber.set(fact.n, { tag: fact.tag, rowId: fact.rowId ?? id })
        }
      }
    }
    if (capture.rows.length === 0 && truth.byNumber.size > 0) {
      console.log(`## truth from prompts — the capture carries no rows.jsonl; ${truth.byNumber.size} fact(s) were read from the rows the prompts rendered`)
    }
    // Controls need a body the grader accepts, or the controls themselves are
    // measured against a body that is already broken: a degraded artifact would
    // "fail" every control for the artifact's reason rather than the control's.
    const sample =
      graded.find((summary) => gradeSummary(summary, truth, "sample-probe").verdict === "accepted") ??
      bodies.find((summary) => summary.kind === "fold") ??
      bodies[0]
    const sampleDegraded = gradeSummary(sample, truth, "sample-probe").verdict !== "accepted"
    if (sampleDegraded) {
      // The controls exist to prove the grader can refuse a degraded body. On an
      // input where no body is accepted, running them against a broken sample says
      // nothing about the grader — say so, and let the per-summary lines below
      // carry the artifact's failures.
      console.log(`## controls — no accepted body in this input, so no control runs here; the controls are exercised on an intact input, and #${sample.seq} is graded below with the rest`)
    } else {
      console.log("## controls")
      for (const control of controls(sample, truth)) {
        if (!control.refused) failures += 1
        console.log(`${control.refused ? "ok  " : "FAIL"} control: ${control.name}${control.detail.length === 0 ? "" : ` — ${control.detail}`}`)
      }
    }

    console.log("## summaries")
    for (const [at, summary] of bodies.entries()) {
      if (discarded.has(summary.seq)) continue
      const report = gradeSummary(summary, truth, `summary-${summary.seq}`, loggedFor(run.summaries, summary, at))
      printReport(report)
      if (!report.ok) failures += 1
    }
    printUsage(run)

    // Harness cross-check: metadata the plugin logged must match the body.
    const mismatched = graded.filter((summary) => summary.outChars !== undefined && summary.outChars !== chars(summary.text))
    for (const summary of mismatched) {
      failures += 1
      console.log(`FAIL metadata: summary #${summary.seq} outChars ${summary.outChars} but body is ${chars(summary.text)} chars`)
    }
    const sectionMismatch = graded.filter((summary) => summary.sections !== undefined && summary.sections > 0 && parseBody(summary.text).units.length !== summary.sections)
    for (const summary of sectionMismatch) {
      failures += 1
      console.log(`FAIL metadata: summary #${summary.seq} logged ${summary.sections} section(s), body has ${parseBody(summary.text).units.length}`)
    }
  }
  if (bodyGraded === 0 && failures === 0) {
    console.log(`UNGRADED: no summary body in any input (${metadataOnly} run(s) metadata-only) — body grading needs a capture`)
    process.exit(3)
  }
  console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
  process.exit(failures === 0 ? 0 : 1)
}

if (import.meta.main) main()
