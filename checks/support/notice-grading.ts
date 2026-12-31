// The N11 notice oracle, alone in its own module so it can be exercised without
// a daemon.
//
// A fold announces itself on two channels: a `notice` line in
// `plugin-events.jsonl` (for the agent and for a later reader) and, where the host
// has a surface, a toast in the conversation. Since a fold now writes up to three
// kinds of line — `fold_start` at the paid call, and either a `fold` completion or
// a single `fold_stopped` sentence — the oracle has to grade three shapes instead
// of one. That is a wider input space, and widening an oracle is exactly where an
// acceptance gate can quietly weaken.
//
// So this module carries two graders over the same inputs:
//
//   `legacyGradeNotices`  the pre-change predicate, unchanged: every notice line
//                         must be a `fold` completion with rows and both
//                         estimates, its handles must match the committed set,
//                         and the line count must sit inside the fold-turn band.
//                         It is kept only as the reference the new grader is
//                         measured against.
//   `gradeNotices`        the shipped grader: the same completion requirements on
//                         `fold` lines, plus shape grading and separate counting
//                         for the two new kinds.
//
// `checks/notice-grading.ts` proves the two agree on the input space the old
// contract could produce — so the widening cannot have relaxed anything — and
// proves the new grader still rejects every violation the old one rejected. The
// replay harness imports `gradeNotices` for condition N11 and runs
// `noticeGradingSelfTest` as N11o.
//
// Nothing here imports the shim: an oracle that graded the shim with the shim's
// own functions could not see the defects it exists to find.

export interface NoticeGradingInput {
  /** Every `notice` line the arm's event log holds, in order. */
  readonly notices: ReadonlyArray<any>
  /** Summariser calls the arm made — a start line is owed by each attempt. */
  readonly calls: number
  /** Summariser calls that were not thrown. */
  readonly folds: number
  /** Rollups folded alongside those calls. */
  readonly rollups: number
  /** Distinct turns whose checkpoint depth rose. */
  readonly foldTurns: number
  /** Block handles the session committed; a notice may name only these. */
  readonly committedHandles: ReadonlySet<string>
  /** `admission` lines and requests observed, for the one-per-request check. */
  readonly admissions: number
  readonly requests: number
  /** Admission lines that reported rows removed, and whether their shape holds. */
  readonly foldAnnouncements: number
  readonly announcementWellFormed: boolean
  /** Whether the dispatched array carried a checkpoint envelope. */
  readonly checkpointVisible: boolean
  /** No chat surface (the installed server plugin context) versus a TUI host. */
  readonly serverMode: boolean
  /** Toasts the host received, each `{ surface, payload }`. */
  readonly toasts: ReadonlyArray<any>
}

export interface NoticeGradingResult {
  readonly ok: boolean
  readonly detail: string
}

const NOTICE_KINDS = new Set(["fold_start", "fold", "fold_stopped"])
const MAX_NOTICE_TEXT = 200

/** `plugin/notice.ts` sends `{message, variant, sessionID}`; anything else is a
 *  payload a real toast cannot render. */
export function toastPayloadWellFormed(entry: any): boolean {
  const payload = entry?.payload ?? {}
  return typeof payload?.message === "string" && payload.message.length > 0 && payload.message.length <= MAX_NOTICE_TEXT
}

function toastSurfaceOf(toasts: ReadonlyArray<any>): string | null {
  return toasts.length === 0 ? null : String(toasts[0]?.surface ?? "unknown")
}

function noticeShapeWellFormed(line: any): boolean {
  const detail = line?.detail ?? {}
  return (
    typeof detail.kind === "string" &&
    NOTICE_KINDS.has(detail.kind) &&
    typeof detail.text === "string" &&
    detail.text.length > 0 &&
    detail.text.length <= MAX_NOTICE_TEXT &&
    typeof detail.shown === "boolean"
  )
}

function completionShapeWellFormed(line: any): boolean {
  const detail = line?.detail ?? {}
  return typeof detail.rows === "number" && typeof detail.before === "number" && typeof detail.after === "number"
}

function namedHandlesOf(notices: ReadonlyArray<any>): Set<string> {
  // Read over every notice line, not just the completions: a handle claimed on a
  // start or stop line is still a handle claimed to a person, so it has to name a
  // block this session actually committed.
  return new Set(notices.flatMap((line) => (Array.isArray(line?.detail?.handles) ? line.detail.handles : [])))
}

export interface Coverage {
  covered: boolean
  invented: string[]
  missing: string[]
}

/**
 * The two-set coverage rule every oracle here shares: what the artifact claims
 * to carry against what the source says it must carry. `invented` names claims
 * with no source, `missing` names source entries with no claim, and `covered`
 * is true only when both are empty. Exported because the ledger fidelity grader
 * applies the same rule to item ids, and two copies of it could drift apart.
 */
export function coverageOf(named: Iterable<string>, committed: ReadonlySet<string>): Coverage {
  const seen = named instanceof Set ? named : new Set(named)
  const invented = [...seen].filter((name) => !committed.has(name))
  const missing = [...committed].filter((name) => !seen.has(name))
  return { covered: invented.length === 0 && missing.length === 0, invented, missing }
}

function handleCoverage(notices: ReadonlyArray<any>, committed: ReadonlySet<string>): Coverage {
  return coverageOf(namedHandlesOf(notices), committed)
}

function chatSideOk(input: NoticeGradingInput): boolean {
  if (input.serverMode) {
    // A server-side plugin context has no `ui` and no `client`: the fold leaves a
    // line with `shown:false` and calls no toast.
    return input.notices.every((line) => line?.detail?.shown === false) && input.toasts.length === 0
  }
  // A TUI host: every line reaches a person exactly once, through the surface the
  // installed binary exposes.
  return input.toasts.length === input.notices.length && input.toasts.every(toastPayloadWellFormed) && toastSurfaceOf(input.toasts) === "ui.toast.show"
}

function commonConjuncts(input: NoticeGradingInput): boolean {
  return (
    input.folds > 0 &&
    input.foldAnnouncements >= 1 &&
    input.admissions === input.requests &&
    input.announcementWellFormed &&
    input.checkpointVisible
  )
}

/**
 * The pre-change N11 predicate, kept verbatim in behaviour: at that revision a
 * fold wrote exactly one notice line, and it was a completion.
 */
export function legacyGradeNotices(input: NoticeGradingInput): NoticeGradingResult {
  const noticesWellFormed = input.notices.every((line) => {
    const detail = line?.detail ?? {}
    return (
      detail.kind === "fold" &&
      typeof detail.text === "string" &&
      detail.text.length > 0 &&
      detail.text.length <= MAX_NOTICE_TEXT &&
      typeof detail.rows === "number" &&
      typeof detail.before === "number" &&
      typeof detail.after === "number"
    )
  })
  const { covered, invented, missing } = handleCoverage(input.notices, input.committedHandles)
  const ok =
    commonConjuncts(input) &&
    input.notices.length >= input.foldTurns &&
    input.notices.length <= input.folds + input.rollups &&
    noticesWellFormed &&
    covered &&
    chatSideOk(input)
  const detail = `${input.notices.length} notice line(s) for ${input.foldTurns} folding turn(s) and ${input.folds} fold(s) + ${input.rollups} rollup(s); well-formed=${noticesWellFormed}, handles covered=${covered}${invented.length > 0 ? ` (unknown ${JSON.stringify(invented)})` : ""}${missing.length > 0 ? ` (missing ${JSON.stringify(missing)})` : ""}`
  return { ok, detail }
}

/** The shipped grader: completion requirements unchanged, the two new kinds
 *  graded for shape and counted separately. */
export function gradeNotices(input: NoticeGradingInput): NoticeGradingResult {
  const ofKind = (kind: string) => input.notices.filter((line) => line?.detail?.kind === kind)
  const completions = ofKind("fold")
  const starts = ofKind("fold_start")
  const stops = ofKind("fold_stopped")
  const noticesWellFormed = input.notices.every(noticeShapeWellFormed)
  const completionsWellFormed = completions.every(completionShapeWellFormed)
  const stopsWellFormed = stops.every((line) => typeof line?.detail?.reason === "string")
  const { covered, invented, missing } = handleCoverage(input.notices, input.committedHandles)
  const toastShape = input.toasts.every(toastPayloadWellFormed)
  const surface = toastSurfaceOf(input.toasts)
  // One completion per turn that folded, never one per sync and never one per
  // summary when a turn commits twice: the lower bound is the number of folding
  // turns (a turn that folds must tell someone), the upper bound is the number of
  // committed summaries (a notice cannot outnumber what was folded). A start line
  // is written at every paid summariser call and is idempotent within a turn, so
  // starts cannot outnumber the calls and cannot be zero when a call was made —
  // note `folds` counts only calls that were not thrown, which is why it is the
  // wrong denominator there. A stop line can only answer a start line.
  const ok =
    commonConjuncts(input) &&
    completions.length >= input.foldTurns &&
    completions.length <= input.folds + input.rollups &&
    starts.length <= input.calls &&
    (input.calls === 0 || starts.length >= 1) &&
    stops.length <= starts.length &&
    noticesWellFormed &&
    completionsWellFormed &&
    stopsWellFormed &&
    covered &&
    (input.serverMode
      ? input.notices.every((line) => line?.detail?.shown === false) && input.toasts.length === 0
      : input.toasts.length === input.notices.length && toastShape && surface === "ui.toast.show")
  const detail =
    `${input.foldAnnouncements} admission line(s) with rows removed for ${input.folds} fold(s), ` +
    `${input.admissions} admission line(s) for ${input.requests} request(s) (exactly one per request — no per-sync duplication), ` +
    `well-formed=${input.announcementWellFormed}, checkpoint envelope in the dispatched array=${input.checkpointVisible}; ` +
    `${input.notices.length} notice event(s) — ${starts.length} start line(s) for ${input.calls} summariser call(s), ` +
    `${completions.length} completion(s) for ${input.foldTurns} folding turn(s) (at least one per folding turn, at most one per committed summary of ` +
    `${input.folds} fold(s) + ${input.rollups} rollup(s)), ${stops.length} stop line(s); ` +
    `well-formed=${noticesWellFormed && completionsWellFormed && stopsWellFormed}, handles covered=${covered}` +
    `${invented.length > 0 ? ` (unknown ${JSON.stringify(invented)})` : ""}${missing.length > 0 ? ` (missing ${JSON.stringify(missing)})` : ""}; ` +
    `chat surface: ${
      input.serverMode
        ? `server-side only — notices carry shown:false (${input.notices.filter((line) => line?.detail?.shown === false).length}/${input.notices.length}) and no toast was called, which is what the installed server plugin context can do`
        : `TUI-side stub — ${input.toasts.length} toast(s) for ${input.notices.length} notice(s) via ${surface ?? "no surface used"}, well-formed=${toastShape}`
    }`
  return { ok, detail }
}

/**
 * Synthetic lines only: no daemon, no replay. Green controls first, so a red
 * below means something, then every violation the contract names.
 */
export function noticeGradingSelfTest(): { ok: boolean; detail: string } {
  const notice = (kind: string, extra: Record<string, unknown> = {}) => ({
    kind: "notice",
    detail: { kind, text: `${kind} said something short`, shown: false, ...extra },
  })
  const started = (extra: Record<string, unknown> = {}) => notice("fold_start", extra)
  const completed = (handles: string[] = ["blk:1"], extra: Record<string, unknown> = {}) =>
    notice("fold", { rows: 2, before: 12_000, after: 900, handles, ...extra })
  const stopped = (extra: Record<string, unknown> = {}) => notice("fold_stopped", { reason: "failed", ...extra })
  const toast = (surface = "ui.toast.show") => ({
    surface,
    payload: { message: "Context folded: 2 rows removed, estimated 12000 → 900 tokens, checkpoint blk:1." },
  })
  const base: NoticeGradingInput = {
    notices: [],
    calls: 1,
    folds: 1,
    rollups: 0,
    foldTurns: 1,
    committedHandles: new Set(["blk:1"]),
    admissions: 1,
    requests: 1,
    foldAnnouncements: 1,
    announcementWellFormed: true,
    checkpointVisible: true,
    serverMode: true,
    toasts: [],
  }
  const grade = (patch: Partial<NoticeGradingInput>) => gradeNotices({ ...base, ...patch })
  const greenServer = grade({ notices: [started(), completed()] }).ok
  const greenTui = grade({ notices: [started(), completed()], serverMode: false, toasts: [toast(), toast()] }).ok
  const greenStopBesideAFold = grade({ notices: [started(), stopped(), started(), completed()], calls: 2 }).ok
  const reds: Array<[string, boolean]> = [
    ["a completion without rows and estimates", grade({ notices: [started(), notice("fold", { handles: ["blk:1"] })] }).ok],
    ["a completion that names no handle", grade({ notices: [started(), completed([])] }).ok],
    ["a handle nobody committed, on a completion", grade({ notices: [started(), completed(["blk:99"])] }).ok],
    ["a handle nobody committed, on a start line", grade({ notices: [started({ handles: ["blk:99"] }), completed()] }).ok],
    ["a notice of an unknown kind", grade({ notices: [started(), completed(), notice("fold_extra")] }).ok],
    ["a notice with no text", grade({ notices: [started(), completed(), started({ text: "" })] }).ok],
    ["a notice with a text no person could read", grade({ notices: [started(), completed(), started({ text: "x".repeat(201) })] }).ok],
    ["two completions for one committed summary", grade({ notices: [started(), completed(), completed()] }).ok],
    ["a folding turn that never said it folded", grade({ notices: [started(), stopped()] }).ok],
    ["a paid call with no start line", grade({ notices: [completed()] }).ok],
    ["more start lines than calls", grade({ notices: [started(), started(), completed()], calls: 1 }).ok],
    ["a stop line with no start line to answer", grade({ notices: [completed(), stopped()] }).ok],
    ["a stop line with no reason", grade({ notices: [started(), completed(), started(), stopped({ reason: undefined })] }).ok],
    ["a server-mode notice claiming it was shown", grade({ notices: [started({ shown: true }), completed()] }).ok],
    ["a toast from a server-side host", grade({ notices: [started(), completed()], toasts: [toast()] }).ok],
    ["a TUI host that missed a line", grade({ notices: [started(), completed()], serverMode: false, toasts: [toast()] }).ok],
    ["a TUI host reached through the wrong surface", grade({ notices: [started(), completed()], serverMode: false, toasts: [toast("client.tui.toast.show"), toast("client.tui.toast.show")] }).ok],
    ["a toast no real surface could render", grade({ notices: [started(), completed()], serverMode: false, toasts: [toast(), { surface: "ui.toast.show", payload: {} }] }).ok],
    ["no fold at all", grade({ notices: [], folds: 0, foldTurns: 0, calls: 0 }).ok],
    ["two admission lines for one request", grade({ notices: [started(), completed()], admissions: 2 }).ok],
    ["an arm with no admission line naming rows removed", grade({ notices: [started(), completed()], foldAnnouncements: 0 }).ok],
  ]
  const missed = reds.filter(([, accepted]) => accepted === true).map(([what]) => what)
  const ok = greenServer && greenTui && greenStopBesideAFold && missed.length === 0
  return {
    ok,
    detail: `legitimate server shape=${greenServer}, legitimate TUI shape=${greenTui}, a stop beside a real fold=${greenStopBesideAFold}; ${reds.length} violation(s) fed in, ${missed.length} not rejected${missed.length > 0 ? ` ${JSON.stringify(missed)}` : ""}`,
  }
}
