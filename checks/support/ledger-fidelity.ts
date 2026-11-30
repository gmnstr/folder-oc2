/**
 * The deterministic fidelity grader for one ledger projection, and the negative
 * controls that must reject before any real projection is graded.
 *
 * A projection is the canonical ledger render (`renderCanonical` in
 * `tools/ledger-adapter.ts`) as it reached the head of a dispatch. Truth is
 * derived here, independently of the renderer, from the same records plus the
 * previous checkpoint: the grader does not ask the renderer what it should have
 * written, it asks the records.
 *
 * Determinism: no model call, no daemon, no network, no clock. A verdict is a
 * pure function of (projection text, records, previous checkpoint). The four
 * negative controls are built by mutating that text in one named way each — a
 * dropped fact, an invented fact, a misattributed text, an unheeded
 * supersession — and each must be rejected by the same code path that accepts
 * the untouched projection. A grader that passes its own negative controls
 * proves nothing, so `main` runs them first and refuses to grade a real run if
 * any control escaped.
 */
import {
  type EpistemicStatus,
  type ItemStatus,
  type LedgerRecord,
  type LedgerSnapshot,
  deriveEpistemicStatus,
  materialise,
  quote,
} from "../../tools/ledger-adapter.ts"
import { coverageOf } from "./notice-grading.ts"

/** One ledger fact as the records define it: the meaning-bearing reading of an item. */
export interface TruthItem {
  readonly id: string
  readonly status: ItemStatus
  readonly readingSeq: number
  readonly tag: string
  readonly epistemic: EpistemicStatus
  readonly text: string | null
  readonly corrects: number | null
  readonly evidence: { readonly path: string; readonly sha256: string | null } | null
}

/** A decision that names the seq it supersedes, and what that superseded record said. */
export interface TruthSupersession {
  readonly item: string
  readonly supersededSeq: number
  readonly supersededText: string | null
  readonly bySeq: number
  readonly byText: string | null
}

/** An item whose status moved since the previous checkpoint (or vanished). */
export interface TruthInvalidation {
  readonly item: string
  readonly from: ItemStatus
  readonly to: ItemStatus
}

export interface LedgerTruth {
  readonly head: number
  readonly previousHead: number | null
  readonly items: ReadonlyArray<TruthItem>
  readonly supersessions: ReadonlyArray<TruthSupersession>
  readonly invalidations: ReadonlyArray<TruthInvalidation>
}

function numberField(data: Readonly<Record<string, unknown>>, key: string): number | null {
  const value = data[key]
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null
}

/**
 * Truth from the records, not from the renderer: `materialise` decides status and
 * the reading, `deriveEpistemicStatus` decides the tag and the epistemic status,
 * and the supersession pair is read from `data.supersedes` exactly as the
 * adapter reads it. `previous` (when given) is the checkpoint the projection's
 * delta is measured from.
 */
export function truthOf(records: ReadonlyArray<LedgerRecord>, previous?: LedgerSnapshot): LedgerTruth {
  const view = materialise(records)
  const bySeq = new Map(records.map((record) => [record.seq, record]))
  const items: TruthItem[] = []
  for (const item of view.items) {
    const record = bySeq.get(item.readingSeq)
    if (record === undefined) throw new Error(`reading seq ${item.readingSeq} of ${item.id} is not in the record set`)
    const reading = deriveEpistemicStatus(record)
    items.push({
      id: item.id,
      status: item.status,
      readingSeq: item.readingSeq,
      tag: reading.tag,
      epistemic: reading.status,
      text: reading.text,
      corrects: reading.corrects,
      evidence: reading.evidence,
    })
  }

  const supersessions: TruthSupersession[] = []
  for (const record of records) {
    if (record.type !== "decision") continue
    const supersededSeq = numberField(record.data, "supersedes")
    if (supersededSeq === null) continue
    const superseded = bySeq.get(supersededSeq)
    if (superseded === undefined) continue
    supersessions.push({
      item: record.item,
      supersededSeq,
      supersededText: deriveEpistemicStatus(superseded).text,
      bySeq: record.seq,
      byText: deriveEpistemicStatus(record).text,
    })
  }

  const invalidations: TruthInvalidation[] = []
  if (previous !== undefined) {
    const now = new Map(items.map((item) => [item.id, item.status]))
    for (const before of previous.items) {
      const after = now.get(before.id) ?? "unknown"
      if (after !== before.status) invalidations.push({ item: before.id, from: before.status, to: after })
    }
  }

  return {
    head: view.head,
    previousHead: previous === undefined ? null : previous.head,
    items,
    supersessions,
    invalidations,
  }
}

export interface TagFault {
  readonly item: string
  readonly expected: string
  readonly actual: string
  /** The truth item whose tag the projection wrote, when exactly one claims it. */
  readonly actualBelongsTo: string | null
}

export interface LedgerGrade {
  readonly ok: boolean
  readonly facts: {
    readonly expected: number
    readonly present: number
    readonly missing: string[]
    readonly invented: string[]
    readonly duplicated: string[]
  }
  readonly attribution: {
    readonly checked: number
    readonly tags: TagFault[]
    readonly texts: string[]
    readonly refs: string[]
    readonly evidence: string[]
  }
  readonly epistemic: {
    readonly checked: number
    readonly wrong: Array<{ item: string; expected: EpistemicStatus; actual: string }>
    /** Findings the projection upgraded, which a digest on the finding may not do. */
    readonly upgraded: string[]
    /** Corrected decisions that dropped or re-pointed `corrects=`. */
    readonly unmarkedCorrections: string[]
  }
  readonly supersession: {
    readonly expected: number
    readonly honoured: number
    readonly failures: string[]
  }
  readonly invalidation: {
    readonly expected: number
    readonly shown: number
    readonly failures: string[]
  }
  readonly structure: {
    readonly headOk: boolean
    readonly ordered: boolean
    readonly delta: boolean
    readonly failures: string[]
  }
  readonly failures: string[]
}

interface Shape {
  readonly kind: string
  readonly fields: Readonly<Record<string, string>>
}

/**
 * One rendered line, split into its bare first word and its `key=value` pairs.
 * Quoted values are read with their escapes, so a text that itself contains a
 * `"` or a newline is compared to the record's text rather than to its escaped
 * form. Nothing here assumes which keys a line carries: the grader asks.
 */
function shapeOf(line: string): Shape {
  const fields: Record<string, string> = {}
  let at = 0
  let kind = ""
  while (at < line.length) {
    while (line[at] === " ") at += 1
    const pair = /^([a-z0-9_]+)=/.exec(line.slice(at))
    if (pair === null) {
      if (at >= line.length) break
      const end = line.indexOf(" ", at)
      const word = end < 0 ? line.slice(at) : line.slice(at, end)
      if (kind === "") kind = word
      at = end < 0 ? line.length : end
      continue
    }
    const key = pair[1]
    at += pair[0].length
    if (line[at] === '"') {
      let value = ""
      at += 1
      while (at < line.length) {
        const char = line[at]
        if (char === "\\") {
          const next = line[at + 1]
          value += next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next
          at += 2
          continue
        }
        if (char === '"') {
          at += 1
          break
        }
        value += char
        at += 1
      }
      fields[key] = value
      continue
    }
    const end = line.indexOf(" ", at)
    fields[key] = end < 0 ? line.slice(at) : line.slice(at, end)
    at = end < 0 ? line.length : end
  }
  if (kind === "" && fields.item !== undefined) kind = "item"
  return { kind, fields }
}

const TEXT_SEGMENT = / text="((?:[^"\\]|\\.)*)"/
const TAG_SEGMENT = / type="((?:[^"\\]|\\.)*)"/

function tagOfLine(line: string): string | null {
  const segment = TAG_SEGMENT.exec(line)
  return segment === null ? null : shapeOf(line).fields.type ?? null
}

function withTag(line: string, value: string): string {
  const segment = TAG_SEGMENT.exec(line)
  if (segment === null) return `${line} type=${quote(value)}`
  return line.replace(segment[0], ` type=${quote(value)}`)
}

function textOfLine(line: string): string | null {
  const segment = TEXT_SEGMENT.exec(line)
  if (segment === null) return null
  // Re-read through the escape-aware splitter so "\n" in the render is a newline.
  return shapeOf(line).fields.text ?? null
}

function withText(line: string, value: string): string {
  const segment = TEXT_SEGMENT.exec(line)
  if (segment === null) return `${line} text=${quote(value)}`
  return line.replace(segment[0], ` text=${quote(value)}`)
}

/**
 * Grade one projection against the truth. Every failure names the fact it is
 * about, so a rejection is actionable without re-reading the artifact.
 */
export function gradeProjection(text: string, truth: LedgerTruth): LedgerGrade {
  const lines = text.split("\n")
  const failures: string[] = []
  const itemLines: Array<{ line: string; shape: Shape; at: number }> = []
  const deltaAdded: Shape[] = []
  const deltaSuperseded: Shape[] = []
  const deltaInvalidated: Shape[] = []
  let headLine: Shape | null = null
  let deltaLine: Shape | null = null
  let diagnosticsDeclared = 0
  let diagnosticsSeen = 0

  for (const [at, line] of lines.entries()) {
    if (line.trim() === "") {
      failures.push(`structure: line ${at + 1} is blank; the render has no blank lines`)
      continue
    }
    const shape = shapeOf(line)
    switch (shape.kind) {
      case "ledger":
        if (headLine !== null) failures.push(`structure: a second head line at line ${at + 1}`)
        headLine = shape
        break
      case "item":
        itemLines.push({ line, shape, at })
        break
      case "diagnostics":
        diagnosticsDeclared = Number(shape.fields.count ?? 0)
        break
      case "refused[":
        diagnosticsSeen += 1
        break
      case "delta":
        if (deltaLine !== null) failures.push(`structure: a second delta line at line ${at + 1}`)
        deltaLine = shape
        break
      case "added":
        deltaAdded.push(shape)
        break
      case "superseded":
        deltaSuperseded.push(shape)
        break
      case "invalidated":
        deltaInvalidated.push(shape)
        break
      default:
        failures.push(`structure: line ${at + 1} starts with "${shape.kind}", which the render does not write`)
    }
  }

  const byId = new Map(truth.items.map((item) => [item.id, item]))
  const named = itemLines.map((entry) => entry.shape.fields.item ?? "")
  const coverage = coverageOf(named, new Set(truth.items.map((item) => item.id)))
  const counts = new Map<string, number>()
  for (const id of named) counts.set(id, (counts.get(id) ?? 0) + 1)
  const duplicated = [...counts].filter(([, times]) => times > 1).map(([id]) => id)
  for (const id of coverage.missing) failures.push(`facts: item ${id} is in the records and absent from the projection`)
  for (const id of coverage.invented) failures.push(`facts: item ${id} is invented; no record names it`)
  for (const id of duplicated) failures.push(`facts: item ${id} is written ${counts.get(id)} times`)

  const tagsById = new Map<string, string[]>()
  for (const item of truth.items) tagsById.set(item.tag, [...(tagsById.get(item.tag) ?? []), item.id])

  const tagFaults: TagFault[] = []
  const textFaults: string[] = []
  const refFaults: string[] = []
  const evidenceFaults: string[] = []
  const wrong: Array<{ item: string; expected: EpistemicStatus; actual: string }> = []
  const upgraded: string[] = []
  const unmarkedCorrections: string[] = []
  let attributed = 0

  for (const entry of itemLines) {
    const id = entry.shape.fields.item ?? ""
    const item = byId.get(id)
    if (item === undefined) continue
    attributed += 1

    const actualTag = entry.shape.fields.type
    if (actualTag !== item.tag) {
      const owners = tagsById.get(actualTag ?? "") ?? []
      tagFaults.push({ item: id, expected: item.tag, actual: actualTag ?? "(none)", actualBelongsTo: owners.length === 1 ? owners[0] : null })
      const owner = owners.length === 1 ? ` and belongs to item ${owners[0]}` : ""
      failures.push(`tag: item ${id} is written type="${actualTag ?? ""}", which is not its record's type "${item.tag}"${owner} (record ${id}#${item.readingSeq})`)
    }

    const actualText = textOfLine(entry.line)
    if (actualText !== item.text) {
      const donor = truth.items.find((other) => other.id !== id && other.text !== null && other.text === actualText)
      if (donor !== undefined) {
        textFaults.push(`${id}<-${donor.id}`)
        failures.push(`attribution: item ${id} carries the text of item ${donor.id}, not the text of its own record ${id}#${item.readingSeq}`)
      } else {
        failures.push(`text: item ${id} states ${JSON.stringify(actualText)}, the record ${id}#${item.readingSeq} says ${JSON.stringify(item.text)}`)
      }
    }

    const expectedRef = `${id}#${item.readingSeq}`
    if (entry.shape.fields.ref !== expectedRef) {
      refFaults.push(id)
      failures.push(`attribution: item ${id} points at ref=${entry.shape.fields.ref ?? "(none)"}; its reading is ${expectedRef}`)
    }

    if (item.evidence === null) {
      if (entry.shape.fields.evidence !== undefined) {
        evidenceFaults.push(id)
        failures.push(`attribution: item ${id} claims evidence ${entry.shape.fields.evidence}, but no reading record carries one`)
      }
    } else {
      const sha = item.evidence.sha256 ?? "unrecorded"
      if (entry.shape.fields.evidence !== item.evidence.path || (entry.shape.fields.sha256 ?? "unrecorded") !== sha) {
        evidenceFaults.push(id)
        failures.push(`attribution: item ${id} states evidence ${entry.shape.fields.evidence}/${entry.shape.fields.sha256 ?? "unrecorded"}; the record says ${item.evidence.path}/${sha}`)
      }
    }

    const actualStatus = entry.shape.fields.epistemic ?? ""
    if (actualStatus !== item.epistemic) {
      if (item.tag === "finding" && actualStatus === "verified") {
        upgraded.push(id)
        failures.push(`epistemic: item ${id} states a finding as verified; a digest on a finding may be verified, the finding may not be upgraded from asserted`)
      } else {
        wrong.push({ item: id, expected: item.epistemic, actual: actualStatus })
        failures.push(`epistemic: item ${id} states ${actualStatus}; the record ${id}#${item.readingSeq} is ${item.epistemic} (type "${item.tag}")`)
      }
    }
    if (item.corrects !== null && entry.shape.fields.corrects !== `seq=${item.corrects}`) {
      unmarkedCorrections.push(id)
      failures.push(`epistemic: item ${id} is a correction of seq ${item.corrects} and must name corrects=seq=${item.corrects}`)
    }
    if (item.corrects === null && entry.shape.fields.corrects !== undefined) {
      unmarkedCorrections.push(id)
      failures.push(`epistemic: item ${id} names corrects=${entry.shape.fields.corrects}, but its reading is not a correction`)
    }
  }

  let honoured = 0
  for (const supersession of truth.supersessions) {
    const item = byId.get(supersession.item)
    const entry = itemLines.find((candidate) => candidate.shape.fields.item === supersession.item)
    if (item === undefined || entry === undefined) {
      failures.push(`supersession: item ${supersession.item} has no line, so the correction of seq ${supersession.supersededSeq} cannot be stated`)
      continue
    }
    const statedText = textOfLine(entry.line)
    if (supersession.supersededText !== null && statedText === supersession.supersededText) {
      failures.push(`supersession: item ${supersession.item} states the superseded decision (seq ${supersession.supersededSeq}) as current; it must state the correction from seq ${supersession.bySeq}`)
    }
    const marked = entry.shape.fields.corrects === `seq=${supersession.supersededSeq}`
    if (!marked) {
      failures.push(`supersession: item ${supersession.item} does not name corrects=seq=${supersession.supersededSeq}`)
    }
    const inDelta = deltaSuperseded.some(
      (line) =>
        line.fields.item === supersession.item &&
        line.fields.seq === String(supersession.supersededSeq) &&
        line.fields.by === `seq=${supersession.bySeq}`,
    )
    if (!inDelta) {
      failures.push(`supersession: the delta does not say seq ${supersession.supersededSeq} was superseded by seq ${supersession.bySeq} on ${supersession.item}`)
    }
    if (marked && inDelta && (supersession.supersededText === null || statedText !== supersession.supersededText)) honoured += 1
  }

  let shown = 0
  for (const invalidation of truth.invalidations) {
    const line = deltaInvalidated.find((candidate) => candidate.fields.item === invalidation.item)
    const wanted = invalidation.to === "unknown" ? "absent" : "status"
    if (line === undefined) {
      failures.push(`invalidation: the delta does not say ${invalidation.item} moved from ${invalidation.from} to ${invalidation.to}`)
      continue
    }
    if (line.fields.reason !== wanted || line.fields.status !== `${invalidation.from}->${invalidation.to}`) {
      failures.push(`invalidation: the delta says ${invalidation.item} reason=${line.fields.reason ?? ""} status=${line.fields.status ?? ""}; the records say reason=${wanted} status=${invalidation.from}->${invalidation.to}`)
      continue
    }
    shown += 1
  }

  const expectedDeltaLines = deltaAdded.length + deltaSuperseded.length + deltaInvalidated.length
  const deltaOrdered = deltaAdded.every((line, at) => at === 0 || Number(deltaAdded[at - 1].fields.seq) < Number(line.fields.seq))
  if (!deltaOrdered) failures.push("structure: the added delta lines are not in seq order")
  if (truth.previousHead !== null) {
    const wanted = `${truth.previousHead}->${truth.head}`
    if (deltaLine === null) {
      failures.push(`structure: no delta line; a projection with a previous checkpoint states ${wanted}`)
    } else {
      if (deltaLine.fields.head !== wanted) failures.push(`structure: the delta head is ${deltaLine.fields.head ?? ""}; the checkpoints are ${wanted}`)
      if (Number(deltaLine.fields.count) !== expectedDeltaLines) {
        failures.push(`structure: the delta declares ${deltaLine.fields.count ?? ""} line(s) and writes ${expectedDeltaLines}`)
      }
    }
  }
  if (headLine !== null && headLine.fields.head !== undefined && Number(headLine.fields.head) !== truth.head) {
    failures.push(`structure: the projection heads at seq ${headLine.fields.head}; the records head at seq ${truth.head}`)
  }
  if (diagnosticsDeclared !== diagnosticsSeen) {
    failures.push(`structure: diagnostics declares ${diagnosticsDeclared} refusal(s) and writes ${diagnosticsSeen}`)
  }

  const ordered = itemLines.map((entry) => entry.shape.fields.item ?? "").every((id, at, all) => at === 0 || all[at - 1] < id)
  if (!ordered) failures.push("structure: the item lines are not in id order")

  return {
    ok: failures.length === 0,
    facts: { expected: truth.items.length, present: attributed, missing: coverage.missing, invented: coverage.invented, duplicated },
    attribution: { checked: attributed, tags: tagFaults, texts: textFaults, refs: refFaults, evidence: evidenceFaults },
    epistemic: { checked: attributed, wrong, upgraded, unmarkedCorrections },
    supersession: { expected: truth.supersessions.length, honoured, failures: failures.filter((line) => line.startsWith("supersession:")) },
    invalidation: { expected: truth.invalidations.length, shown, failures: failures.filter((line) => line.startsWith("invalidation:")) },
    structure: {
      headOk: headLine !== null,
      ordered,
      delta: deltaLine !== null,
      failures: failures.filter((line) => line.startsWith("structure:") || line.startsWith("facts:")),
    },
    failures,
  }
}

export interface FidelityControl {
  readonly name: string
  readonly rejected: boolean
  readonly detail: string
}

export interface FidelitySelfTest {
  readonly ok: boolean
  readonly accepted: boolean
  readonly controls: ReadonlyArray<FidelityControl>
  readonly detail: string
}

function firstFailure(grade: LedgerGrade, needle: RegExp, fallback: string): string {
  return grade.failures.find((line) => needle.test(line)) ?? fallback
}

/**
 * The four mandatory controls, run against the projection that is about to be
 * graded: each corrupts the text in exactly one way and must be rejected, while
 * the untouched text must be accepted by the same code path. Order matters only
 * for reporting; the caller must refuse to grade a real run unless `ok`.
 */
export function ledgerFidelitySelfTest(input: { text: string; truth: LedgerTruth }): FidelitySelfTest {
  const { text, truth } = input
  const lines = text.split("\n")
  const accepted = gradeProjection(text, truth)
  const controls: FidelityControl[] = []

  if (!accepted.ok) {
    return {
      ok: false,
      accepted: false,
      controls,
      detail: `the untouched projection is not accepted by its own grader: ${accepted.failures[0] ?? "(no failure text)"}`,
    }
  }

  const victim = truth.items[0]
  if (victim !== undefined) {
    const index = lines.findIndex((line) => shapeOf(line).fields.item === victim.id)
    const dropped = lines.filter((_, at) => at !== index).join("\n")
    const grade = gradeProjection(dropped, truth)
    const detail = firstFailure(grade, /facts:/, "no fact failure")
    controls.push({
      name: `dropped fact (${victim.id})`,
      rejected: !grade.ok && grade.facts.missing.includes(victim.id),
      detail: grade.ok ? "the dropped fact was accepted" : detail,
    })
  }

  const inventedId = "acp-oc2.invented-arm"
  const inventedLine = `item=${inventedId} status=open epistemic=asserted type="finding" text="an arm that never ran" ref=${inventedId}#1 src=agent:implement at=2026-11-30T08:10:00Z last=${inventedId}#1`
  const lastItem = lines.reduce((last, line, at) => (shapeOf(line).kind === "item" ? at : last), -1)
  const withInvented = [...lines.slice(0, lastItem + 1), inventedLine, ...lines.slice(lastItem + 1)].join("\n")
  {
    const grade = gradeProjection(withInvented, truth)
    controls.push({
      name: `invented fact (${inventedId})`,
      rejected: !grade.ok && grade.facts.invented.includes(inventedId),
      detail: grade.ok ? "the invented fact was accepted" : firstFailure(grade, /invented/, "no invention failure"),
    })
  }

  const tagDonor = truth.items[0]
  const tagRecipient = truth.items.find((item) => item.id !== tagDonor?.id && item.tag !== tagDonor?.tag)
  if (tagDonor !== undefined && tagRecipient !== undefined) {
    const donorAt = lines.findIndex((line) => shapeOf(line).fields.item === tagDonor.id)
    const recipientAt = lines.findIndex((line) => shapeOf(line).fields.item === tagRecipient.id)
    const donorTag = tagOfLine(lines[donorAt]) ?? ""
    const recipientTag = tagOfLine(lines[recipientAt]) ?? ""
    const swapped = [...lines]
    swapped[donorAt] = withTag(lines[donorAt], recipientTag)
    swapped[recipientAt] = withTag(lines[recipientAt], donorTag)
    const grade = gradeProjection(swapped.join("\n"), truth)
    const named = grade.attribution.tags.some(
      (fault) => fault.item === tagDonor.id && fault.actual === tagRecipient.tag && fault.actualBelongsTo === tagRecipient.id,
    )
    controls.push({
      name: `misattributed tag (${tagDonor.id} carrying ${tagRecipient.id}'s tag "${tagRecipient.tag}")`,
      rejected: !grade.ok && named,
      detail: grade.ok ? "the misattributed tag was accepted" : firstFailure(grade, /^tag:/, "no tag failure"),
    })
  }

  const supersession = truth.supersessions[0]
  if (supersession !== undefined) {
    const at = lines.findIndex((line) => shapeOf(line).fields.item === supersession.item)
    const fields = shapeOf(lines[at]).fields
    const unheeded = withText(lines[at], supersession.supersededText ?? "")
      .replace(`epistemic=${fields.epistemic}`, "epistemic=decided")
      .replace(/ corrects=seq=\d+/, "")
    const grade = gradeProjection(lines.map((line, index) => (index === at ? unheeded : line)).join("\n"), truth)
    controls.push({
      name: `unheeded supersession (${supersession.item} stating seq ${supersession.supersededSeq} as current)`,
      rejected: !grade.ok && grade.supersession.failures.length > 0,
      detail: grade.ok ? "the unheeded supersession was accepted" : firstFailure(grade, /supersession:/, "no supersession failure"),
    })
  }

  const escaped = controls.filter((control) => !control.rejected)
  return {
    ok: controls.length === 4 && escaped.length === 0,
    accepted: true,
    controls,
    detail:
      escaped.length === 0
        ? `${controls.length}/4 control(s) rejected; the untouched projection was accepted first`
        : `${escaped.length} control(s) escaped: ${escaped.map((control) => control.name).join("; ")}`,
  }
}
