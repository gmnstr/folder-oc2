/**
 * Retrieval grader for folder-oc2 summaries.
 *
 * Two questions, both answered from the capture alone:
 *
 *   1. Recoverability. Every host row the model can no longer see verbatim must
 *      still come back through `fold_expand` at `depth:"full"`, page by page. The
 *      harness checks this for itself (`summary.json.recoverable`), so the grader
 *      reuses the harness's own fields — `final_expand[]` for handle/pages/chars
 *      and `recoverable` for the counts — and cross-checks the capture against
 *      them instead of re-deriving the lookup. A row that is neither expanded nor
 *      still dispatched in the final request is LOST.
 *
 *   2. Discovery of what an active summary dropped. A summariser may leave a fact
 *      out of the body that stands in the context; the row behind it must still be
 *      reachable. Each fact is classified as: in an active summary; dropped but
 *      recoverable through a stored block; dropped but still in the live window
 *      (dispatched verbatim, so not yet replaced); or dropped and lost.
 *
 * "Active" means a body no later rollup quoted — `activeSummaries` in the support
 * module. "Live window" means the ids in the last context-hook request, i.e. the
 * rows the model was actually sent after the final fold.
 *
 * Negative controls run first: a removed block, a truncated expansion, a fact
 * deleted from an active body and a corrupted harness field must each change the
 * verdict in the intended direction. A grader that cannot tell a degraded capture
 * from an intact one is not evidence.
 *
 *   bun checks/real-summary-retrieval.ts [<capture-dir> ...]
 *
 * With no argument, as `verify.sh` runs it, it grades the recorded run in
 * `checks/fixtures/real-summary`.
 *
 * Exit 0 when every control behaves AND no row or fact is lost.
 */
import {
  activeSummaries,
  factMap,
  loadRunSummary,
  openRun,
  recordedRun,
  reconstruct,
  tagMentions,
  type Capture,
  type Expansion,
  type Fact,
  type Run,
  type SummaryRecord,
} from "./real-summary-retrieval-support.ts"

// ---------------------------------------------------------------------------
// Report shape
// ---------------------------------------------------------------------------

type RowState = "expanded" | "live-window" | "lost"
type FactState = "in-active-summary" | "dropped-recoverable" | "dropped-live-window" | "dropped-lost"

interface RowVerdict {
  id: string
  fact: number | null
  state: RowState
  handle: string | null
}

interface FactVerdict {
  n: number
  id: string
  rowId: string | null
  state: FactState
  /** Blocks whose expansion carries the row, when recoverable that way. */
  handles: string[]
}

interface Report {
  digest: string
  rows: RowVerdict[]
  facts: FactVerdict[]
  active: SummaryRecord[]
  harness: string[]
  failures: string[]
  notes: string[]
}

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------

/** The last context-hook request: what the model was sent after the final fold. */
function liveOf(capture: Capture): Set<string> {
  const last = capture.dispatches[capture.dispatches.length - 1]
  return new Set(last?.ids ?? [])
}

export function grade(capture: Capture, runSummary: any | null, label = capture.dir, override?: Expansion[]): Report {
  const failures: string[] = []
  const notes: string[] = []
  const expansions = override ?? reconstruct(capture.expands)
  const byHandle = new Map(expansions.map((entry) => [entry.handle, entry]))

  // Harness cross-check: the run's own report of the expansion surface, over the
  // handles the engine actually asked for (`blockSeenAt` → `final_expand`).
  const harnessFields = Array.isArray(runSummary?.final_expand) ? (runSummary.final_expand as any[]) : []
  if (harnessFields.length > 0) {
    const harnessHandles = new Set(harnessFields.map((entry) => String(entry.handle)))
    const capturedHandles = new Set(expansions.map((entry) => entry.handle))
    const missingCaptured = harnessFields.filter((entry) => !capturedHandles.has(String(entry.handle)))
    const extraCaptured = expansions.filter((entry) => !harnessHandles.has(entry.handle))
    if (missingCaptured.length > 0) failures.push(`harness: final_expand names ${missingCaptured.length} handle(s) the capture never expanded: ${missingCaptured.map((entry) => entry.handle).join(", ")}`)
    if (extraCaptured.length > 0) notes.push(`capture expanded ${extraCaptured.length} handle(s) absent from final_expand (intermediate blocks)`)

    const pageFaults: string[] = []
    const charFaults: string[] = []
    for (const entry of harnessFields) {
      const observed = byHandle.get(String(entry.handle))
      if (observed === undefined) continue
      if (Boolean(entry.ok) !== (observed.errors.length === 0)) pageFaults.push(`${entry.handle}: harness ok=${String(entry.ok)}, capture errors=${observed.errors.length}`)
      if (Number(entry.pages) !== observed.pages) pageFaults.push(`${entry.handle}: harness ${entry.pages} page(s), capture reconstructs ${observed.pages}`)
      if (Number(entry.chars) !== observed.text.length) charFaults.push(`${entry.handle}: harness ${entry.chars} chars, capture reconstructs ${observed.text.length}`)
    }
    if (pageFaults.length > 0) failures.push(`harness: page count disagrees on ${pageFaults.length} handle(s): ${pageFaults.slice(0, 4).join("; ")}`)
    if (charFaults.length > 0) failures.push(`harness: expansion length disagrees on ${charFaults.length} handle(s): ${charFaults.slice(0, 4).join("; ")}`)
    const recoverable = runSummary?.recoverable
    if (recoverable !== undefined) {
      notes.push(
        `harness recoverable: checked ${String(recoverable.checked)}, ok ${String(recoverable.ok)}, failed ${String(recoverable.failed)}` +
          (recoverable.widest_checked !== undefined ? `, widest ${String(recoverable.widest_checked)}/${String(recoverable.widest_ok)}` : ""),
      )
      if (Number(recoverable.failed) !== 0) failures.push(`harness: ${String(recoverable.failed)} row(s) failed the engine's own recovery check`)
    }
    if (recoverable !== undefined && Number(recoverable.checked) !== capture.rows.length)
      notes.push(`capture saw ${capture.rows.length} row(s) in the context hook; the harness checked ${String(recoverable.checked)} (a row never rendered to the hook is outside this capture)`)
  } else {
    notes.push("no summary.json beside the capture: harness cross-check skipped")
  }

  // Rows.
  const live = liveOf(capture)
  const rowVerdicts: RowVerdict[] = []
  const factOfRow = new Map<string, number>()
  for (const fact of factMap(capture.rows).values()) if (fact.rowId !== null) factOfRow.set(fact.rowId, fact.n)
  for (const row of capture.rows) {
    const hits = expansions.filter((entry) => entry.text.includes(row.text))
    const state: RowState = hits.length > 0 ? "expanded" : live.has(row.id) ? "live-window" : "lost"
    rowVerdicts.push({ id: row.id, fact: factOfRow.get(row.id) ?? null, state, handle: hits[0]?.handle ?? null })
  }
  const lost = rowVerdicts.filter((row) => row.state === "lost")
  if (lost.length > 0)
    failures.push(`recovery: ${lost.length} row(s) neither expanded nor dispatched: ${lost.slice(0, 8).map((row) => row.id).join(", ")}${lost.length > 8 ? ", …" : ""}`)

  // Facts: what the active summaries carry, and whether a dropped one is still reachable.
  const active = activeSummaries(capture.summaries)
  const activeText = active.map((summary) => summary.text).join("\n")
  // Read the active bodies the way they are written, not the way the stub was:
  // a real body says `Turn 7: <tag>` or `T7 <tag>`, and `assertions` only sees
  // `FACT-7 <tag>`. Reading with the id-first parser here would report facts the
  // active summaries carry as dropped — making retrieval look better than it is.
  const byTag = new Map<string, Fact>()
  for (const fact of factMap(capture.rows).values()) byTag.set(fact.tag, fact)
  const activeFacts = new Map<number, string>()
  for (const mention of tagMentions(activeText)) {
    const fact = byTag.get(mention.tag)
    // A tag written beside a different id is a misattribution, not carriage of
    // this fact: the fidelity grader flags it, here it counts as not carried.
    if (fact === undefined || (mention.ref !== null && mention.ref !== fact.n)) continue
    activeFacts.set(fact.n, mention.tag)
  }

  const factVerdicts: FactVerdict[] = []
  for (const fact of [...factMap(capture.rows).values()].sort((a, b) => a.n - b.n)) {
    const row = rowVerdicts.find((candidate) => candidate.id === fact.rowId)
    const handles = expansions.filter((entry) => entry.text.includes(capture.rows.find((candidate) => candidate.id === fact.rowId)?.text ?? "\u0000")).map((entry) => entry.handle)
    let state: FactState
    if (activeFacts.has(fact.n)) state = "in-active-summary"
    else if (handles.length > 0) state = "dropped-recoverable"
    else if (row?.state === "live-window") state = "dropped-live-window"
    else state = "dropped-lost"
    factVerdicts.push({ n: fact.n, id: fact.id, rowId: fact.rowId, state, handles })
  }
  const droppedLost = factVerdicts.filter((fact) => fact.state === "dropped-lost")
  if (droppedLost.length > 0)
    failures.push(`discovery: ${droppedLost.length} fact(s) absent from every active summary and unreachable: ${droppedLost.map((fact) => fact.id).join(", ")}`)

  return { digest: `${capture.summaries.length} summaries / ${capture.rows.length} rows / ${expansions.length} handles`, rows: rowVerdicts, facts: factVerdicts, active, harness: harnessFields.map((entry) => String(entry.handle)), failures, notes }
}

// ---------------------------------------------------------------------------
// Negative controls
// ---------------------------------------------------------------------------

interface Control {
  name: string
  refused: boolean
  detail: string
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** A row the grader expects to be lost once its only block is removed: expanded,
 *  carrying a fact, and not in the live window. */
function victimOf(capture: Capture, report: Report): RowVerdict | undefined {
  const live = liveOf(capture)
  return report.rows.find((row) => row.state === "expanded" && !live.has(row.id) && row.fact !== null)
}

export function controls(capture: Capture, runSummary: any | null, run: Run | null = null): Control[] {
  const out: Control[] = []
  const base = grade(capture, runSummary)
  out.push({ name: "intact capture passes", refused: base.failures.length === 0, detail: base.failures.join("; ") })

  const victim = victimOf(capture, base)
  if (victim === undefined || victim.handle === null) {
    out.push({ name: "removed block is flagged", refused: false, detail: "no expanded fact-bearing row to remove" })
    return out
  }

  // (1) Every block removed that carries the victim row: a row survives only if
  // some expansion still holds its text, and a row can be carried by more than
  // one handle (a rollup's expansion repeats rows its inputs had), so removing
  // one carrier proves nothing. Carriers are found on the RECONSTRUCTED text —
  // a raw part may hold only half of a row that straddles a part boundary.
  const rowText = capture.rows.find((row) => row.id === victim.id)?.text ?? ""
  const rebuilt = reconstruct(capture.expands)
  const carriers = rebuilt.filter((entry) => rowText.length > 0 && entry.text.includes(rowText)).map((entry) => entry.handle)
  const removedReport = grade(capture, null, "control-removed", rebuilt.filter((entry) => !carriers.includes(entry.handle)))
  out.push({
    name: `removing every carrier of ${victim.id} (${carriers.join(", ") || "none"}) loses it`,
    refused: carriers.length > 0 && removedReport.rows.some((row) => row.id === victim.id && row.state === "lost"),
    detail: removedReport.failures[0] ?? "no failure raised",
  })

  // (2) One row's text truncated out of every block that holds it: the row is
  // lost while the blocks themselves still serve, so the check is per row.
  const truncated = rebuilt.map((entry) => ({ ...entry, text: entry.text.split(rowText).join("[row removed]") }))
  const truncatedReport = grade(capture, null, "control-truncated", truncated)
  out.push({
    name: `truncating ${victim.id} out of all ${carriers.length} carrier(s) is flagged`,
    refused: truncatedReport.rows.some((row) => row.id === victim.id && row.state === "lost"),
    detail: truncatedReport.failures[0] ?? "no failure raised",
  })

  // (3) A fact deleted from an active summary: it must move to "dropped but
  // recoverable", not to "dropped and lost" — that is the measured difference.
  // The fact is chosen by TAG through the same reader the grading uses, never by
  // the id-first parser: a real body writes `Turn 7: <tag>` or `T7 <tag>` with no
  // `FACT-7` anywhere, so an id-first pick finds nothing and degrades the control
  // into a spurious failure. A fact written in more than one active body is
  // skipped — deleting it from one leaves it carried by another, and the control
  // would then be measuring the wrong thing.
  const dropped = clone(capture)
  const activeBodies = activeSummaries(dropped.summaries)
  const byTagOf = new Map<string, number>()
  for (const fact of factMap(dropped.rows).values()) byTagOf.set(fact.tag, fact.n)
  const carriage = new Map<number, Set<number>>()
  activeBodies.forEach((summary, index) => {
    for (const mention of tagMentions(summary.text)) {
      const n = byTagOf.get(mention.tag)
      if (n === undefined || (mention.ref !== null && mention.ref !== n)) continue
      const bodies = carriage.get(n) ?? new Set<number>()
      bodies.add(index)
      carriage.set(n, bodies)
    }
  })
  const candidate = [...carriage.entries()].filter(([, bodies]) => bodies.size === 1).sort((a, b) => a[0] - b[0])[0]
  let droppedDetail = "no fact was carried by exactly one active summary"
  let droppedOk = false
  if (candidate !== undefined) {
    const [victimN] = candidate
    const victimTag = [...byTagOf.entries()].find(([, n]) => n === victimN)?.[0] ?? null
    if (victimTag !== null)
      for (const summary of activeBodies)
        if (summary.text.includes(victimTag)) summary.text = summary.text.split(victimTag).join("[tag removed]")
    const droppedReport = grade(dropped, null, "control-dropped-fact")
    const verdict = droppedReport.facts.find((fact) => fact.n === victimN)
    droppedOk = verdict?.state === "dropped-recoverable" || verdict?.state === "dropped-live-window"
    droppedDetail = `FACT-${victimN} (tag ${String(victimTag)}) → ${verdict?.state ?? "missing"} (${verdict?.handles.join(",") ?? "no block"})`
  }
  out.push({ name: "fact deleted from an active summary stays recoverable", refused: droppedOk, detail: droppedDetail })

  // (4) A corrupted harness field must be caught by the cross-check.
  if (runSummary !== null && Array.isArray(runSummary.final_expand) && runSummary.final_expand.length > 0) {
    const corrupted = clone(runSummary)
    corrupted.final_expand[0].pages = Number(corrupted.final_expand[0].pages) + 1
    const corruptedReport = grade(capture, corrupted, "control-harness")
    out.push({
      name: "corrupted final_expand page count is flagged",
      refused: corruptedReport.failures.some((failure) => failure.startsWith("harness:")),
      detail: corruptedReport.failures.find((failure) => failure.startsWith("harness:")) ?? "not flagged",
    })
  }

  // (5) A run log that disagrees with the capture must be caught: the invocation
  // log is the daemon's own account of what it dispatched, so a capture that
  // says otherwise is not a capture of this run.
  if (run !== null && run.records.length > 0) {
    const skewed = clone(run)
    const lastRecord = skewed.records[skewed.records.length - 1]
    const trueCount = Number(lastRecord?.dispatched ?? 0)
    if (lastRecord !== undefined) lastRecord.dispatched = trueCount + 7
    const faults = recordsCheck(skewed)
    out.push({
      name: "a run log that disagrees with the capture is flagged",
      refused: faults.some((fault) => fault.startsWith("records:")),
      detail: faults.find((fault) => fault.startsWith("records:")) ?? "not flagged",
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function summarise(report: Report, label: string): void {
  const counts = (states: string[], pick: string): number => states.filter((state) => state === pick).length
  const rowStates = report.rows.map((row) => row.state)
  const factStates = report.facts.map((fact) => fact.state)
  console.log(`# ${label} (${report.digest})`)
  for (const note of report.notes) console.log(`   note ${note}`)
  console.log(
    `   rows: ${counts(rowStates, "expanded")} expanded, ${counts(rowStates, "live-window")} live window, ${counts(rowStates, "lost")} lost` +
      ` of ${report.rows.length}`,
  )
  console.log(
    `   facts: ${counts(factStates, "in-active-summary")} in ${report.active.length} active summary(ies), ` +
      `${counts(factStates, "dropped-recoverable")} dropped but recoverable, ` +
      `${counts(factStates, "dropped-live-window")} dropped but still in the live window, ` +
      `${counts(factStates, "dropped-lost")} dropped and lost`,
  )
  const recoverable = report.facts.filter((fact) => fact.state === "dropped-recoverable")
  if (recoverable.length > 0)
    console.log(`   dropped-recoverable: ${recoverable.map((fact) => `${fact.id} via ${fact.handles.join("+")}`).join(", ")}`)
  const liveOnly = report.facts.filter((fact) => fact.state === "dropped-live-window")
  if (liveOnly.length > 0)
    console.log(`   dropped-live-window: ${liveOnly.map((fact) => fact.id).join(", ")}`)
  // Per stream, so a lost or dropped fact cannot hide behind an arm-level total:
  // the gate is read stream by stream, and a stream is where a fold boundary is.
  const streams = new Map<number, string[]>()
  for (const fact of report.facts) {
    const stream = Math.floor((fact.n - 1) / 10) + 1
    streams.set(stream, [...(streams.get(stream) ?? []), fact.state])
  }
  const perStream = [...streams.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([stream, states]) => `s${String(stream)} ${String(states.filter((state) => state === "in-active-summary").length)}/${String(states.length)} active${states.some((state) => state !== "in-active-summary") ? ` (${states.filter((state) => state === "dropped-live-window").length} live, ${states.filter((state) => state === "dropped-recoverable").length} recoverable, ${states.filter((state) => state === "dropped-lost").length} lost)` : ""}`)
  if (perStream.length > 0) console.log(`   per stream: ${perStream.join("; ")}`)
  for (const failure of report.failures) console.log(`   FAIL ${failure}`)
}

/**
 * The run's own invocation log, cross-checked against the capture.
 *
 * `records.jsonl` is the third independent account of a turn: how many messages
 * the daemon dispatched, which checkpoints stood in them, how many rows the host
 * had. The capture recorded the same request from inside the hook, so the two
 * must agree; a disagreement means the capture is not of this run.
 */
function recordsCheck(run: Run): string[] {
  const faults: string[] = []
  const last = run.records[run.records.length - 1]
  if (last === undefined) return faults
  const lastDispatch = run.capture?.dispatches[run.capture.dispatches.length - 1]
  if (lastDispatch === undefined) return faults
  // A projection that carries at least one block may also carry one shared guidance
  // element beside them: the retrieval paragraph, placed once per projection and
  // outside every block when the run sets `shared_guidance` (plugin/index.ts:1319-1341,
  // `guide = shared && !already && wraps`). It has no row id and no handle, so the
  // daemon counts one more message than the capture's rows and checkpoints. The
  // expectation is read from the run's own policy rather than assumed: a shared run
  // that omits the guide, and a non-shared run that invents a message, both still fail.
  const effective = (run.summary?.policy?.effective ?? {}) as { shared_guidance?: unknown }
  const sharedGuidance = Number(effective.shared_guidance) === 1
  const handles = lastDispatch.handles?.length ?? 0
  const guide = sharedGuidance && handles > 0 ? 1 : 0
  const recorded = lastDispatch.order + handles + guide
  const shape = `${String(lastDispatch.order)} row(s) + ${String(handles)} checkpoint(s)${guide === 1 ? " + 1 shared guidance element" : ""}`
  if (typeof last.dispatched === "number" && recorded !== last.dispatched)
    faults.push(`records: the last request dispatched ${String(last.dispatched)} message(s); the capture recorded ${String(recorded)} (${shape})`)
  if (typeof last.checkpoints === "number" && lastDispatch.handles !== undefined && lastDispatch.handles.length !== last.checkpoints)
    faults.push(`records: the last request carried ${String(last.checkpoints)} checkpoint(s); the capture recorded ${String(lastDispatch.handles.length)}`)
  return faults
}

function main(): void {
  const dirs = process.argv.slice(2).filter((arg) => !arg.startsWith("--"))
  if (dirs.length === 0) dirs.push(recordedRun())
  let failures = 0
  let ungraded = 0
  for (const dir of dirs) {
    // The capture is enrichment, never a prerequisite: a real arm's run directory
    // (summary.json + summaries.jsonl + records.jsonl) is graded for what it can
    // answer, and the row/fact surface is reported as uncovered rather than a crash.
    const run = openRun(dir)
    const capture = run.capture !== null && run.capture.rows.length > 0 ? run.capture : null
    if (capture === null) {
      ungraded += 1
      console.log(`## UNGRADED rows and facts — ${run.captureMiss ?? `${dir}: no capture`}`)
      console.log(`   row-level recovery and dropped-fact discovery need a capture with rows.jsonl and expands.jsonl (this run has ${run.summaries.length} logged summar${run.summaries.length === 1 ? "y" : "ies"} and ${run.records.length} invocation(s))`)
      continue
    }
    const runSummary = run.summary ?? loadRunSummary(dir)
    console.log("## controls")
    for (const control of controls(capture, runSummary, run)) {
      if (!control.refused) failures += 1
      console.log(`${control.refused ? "ok  " : "FAIL"} control: ${control.name}${control.detail.length === 0 ? "" : ` — ${control.detail}`}`)
    }
    console.log("## retrieval")
    const report = grade(capture, runSummary, dir)
    // The run's own invocation log is the third leg of the harness cross-check:
    // it says how many summaries the daemon called for and how many messages the
    // last request carried, which the capture must agree with.
    for (const fault of recordsCheck(run)) {
      report.failures.push(fault)
    }
    summarise(report, dir)
    if (report.failures.length > 0) failures += report.failures.length
    console.log(`${report.failures.length === 0 ? "ok  " : "FAIL"} ${dir}`)
  }
  if (failures > 0) {
    console.log(`FAIL (${failures})`)
    process.exit(1)
  }
  if (ungraded > 0) {
    console.log(`UNGRADED: ${ungraded} of ${dirs.length} input(s) carry no capture — row recovery and dropped-fact discovery were not graded`)
    process.exit(3)
  }
  console.log("PASS")
  process.exit(0)
}

if (import.meta.main) main()
