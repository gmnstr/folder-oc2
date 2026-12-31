// The N11 notice grader, graded.
//
// Replay condition N11 gates acceptance on the fold notices a production-wired arm
// wrote. A fold now writes up to three kinds of notice line — `fold_start` at the
// paid summariser call, and either one `fold` completion or one `fold_stopped`
// sentence — so the condition had to grow from one shape to three. Widening an
// acceptance gate is where a gate can quietly weaken, and the replay that runs the
// real gate needs the Rust daemon, so a self-test living only inside that child
// could never run here. Hence: the grader is a pure module
// (`checks/support/notice-grading.ts`), and this check runs it directly.
//
// Three proofs, all daemon-free:
//
//   1. every violation the pre-change contract rejected is still rejected;
//   2. everything the shipped grader accepts, once the two new kinds of line are
//      deleted, is a trace the pre-change predicate accepts — the widening added
//      requirements and removed none;
//   3. what the widening deliberately *added* is stated as such: a paid call with
//      no start line, which the pre-change contract could not see.
//
// Run: bun checks/notice-grading.ts
import { gradeNotices, legacyGradeNotices, noticeGradingSelfTest, toastPayloadWellFormed, type NoticeGradingInput } from "./support/notice-grading"

let failures = 0
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) console.log(`ok   ${name}${detail === "" ? "" : ` ${detail}`}`)
  else {
    failures++
    console.log(`FAIL ${name}${detail === "" ? "" : ` ${detail}`}`)
  }
}

/**
 * The same trace as the pre-change contract would have produced it: its
 * completion lines, and the toasts that carried those lines (a start or stop line
 * comes with a toast of its own).
 */
function asPreChangeTrace(input: NoticeGradingInput): NoticeGradingInput {
  const carried: number[] = []
  const notices = input.notices.filter((line, index) => {
    if (line?.detail?.kind !== "fold") return false
    carried.push(index)
    return true
  })
  const toasts = input.toasts.filter((_, index) => carried.includes(index))
  return { ...input, notices, toasts }
}

/** A trace the shipped contract writes: it must be accepted, and its completions
 *  must satisfy the pre-change predicate unchanged. */
const accepted = (name: string, input: NoticeGradingInput): void => {
  const now = gradeNotices(input)
  check(`the shipped grader accepts ${name}`, now.ok, now.detail)
  const legacy = legacyGradeNotices(asPreChangeTrace(input))
  check(
    `and with the new kinds of line removed, the pre-change contract accepts it too — the widening removed no requirement`,
    legacy.ok,
    legacy.detail,
  )
}

/** A violation: the shipped grader must reject it, and so must the pre-change one
 *  wherever the trace is one that contract could have produced. */
const failed = (name: string, input: NoticeGradingInput): void => {
  const legacy = legacyGradeNotices(input)
  const now = gradeNotices(input)
  check(`the pre-change contract rejected ${name}`, legacy.ok === false, legacy.detail)
  check(`the shipped grader still rejects it — a wider contract is not a weaker one`, now.ok === false, now.detail)
}

/** A trace the pre-change contract accepted and the shipped one must not: the
 *  widening's deliberate addition, named as such rather than smuggled in. */
const strengthened = (name: string, input: NoticeGradingInput, why: string): void => {
  const legacy = legacyGradeNotices(input)
  const now = gradeNotices(input)
  check(`the pre-change contract accepted ${name}`, legacy.ok, legacy.detail)
  check(`the shipped grader rejects it, as designed: ${why}`, now.ok === false, now.detail)
}

// ---------------------------------------------------------------------------
// The trace shape the pre-change contract produced: one `fold` line, no start
// line and no stop line.
// ---------------------------------------------------------------------------
const line = (extra: Record<string, unknown> = {}) => ({
  kind: "notice",
  detail: { kind: "fold", text: "Context folded: 2 rows removed, estimated 12000 → 900 tokens, checkpoint blk:1.", rows: 2, before: 12_000, after: 900, handles: ["blk:1"], shown: false, ...extra },
})
const started = (extra: Record<string, unknown> = {}) => ({
  kind: "notice",
  detail: { kind: "fold_start", text: "Folding context…", shown: false, ...extra },
})
const stopped = (extra: Record<string, unknown> = {}) => ({
  kind: "notice",
  detail: { kind: "fold_stopped", text: "Context folding stopped: the summary model failed (provider.rate-limit).", reason: "failed", shown: false, ...extra },
})
const toast = (surface = "ui.toast.show", message = "Context folded: 2 rows removed, estimated 12000 → 900 tokens, checkpoint blk:1.") => ({
  surface,
  payload: { message },
})
const base = (patch: Partial<NoticeGradingInput> = {}): NoticeGradingInput => ({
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
  ...patch,
})

// ---------------------------------------------------------------------------
// The shipped traces: a start at the call, then a completion or a stop.
// ---------------------------------------------------------------------------
accepted("a start and a completion on a server-side host", base({ notices: [started(), line()] }))
accepted("a start and a completion on a TUI host, delivered once each", base({ notices: [started(), line()], serverMode: false, toasts: [toast("ui.toast.show", "Folding context…"), toast()] }))
accepted("a completion whose text sits exactly at the 200-char bound", base({ notices: [started(), line({ text: "x".repeat(200) })] }))
accepted("a completion carrying a field the contract never read", base({ notices: [started(), line({ note: "extra" })] }))
accepted("two folds in one turn, two completions, both handles committed", base({
  notices: [started(), line(), started(), { kind: "notice", detail: { ...line().detail, handles: ["blk:2"] } }],
  calls: 2,
  folds: 2,
  committedHandles: new Set(["blk:1", "blk:2"]),
}))

// ---------------------------------------------------------------------------
// Every way the pre-change contract said no.
// ---------------------------------------------------------------------------
failed("a completion with no rows", base({ notices: [started(), line({ rows: undefined })] }))
failed("a completion with no before-estimate", base({ notices: [started(), line({ before: undefined })] }))
failed("a completion with no after-estimate", base({ notices: [started(), line({ after: undefined })] }))
failed("a completion with an empty text", base({ notices: [started(), line({ text: "" })] }))
failed("a completion with a text one char over the bound", base({ notices: [started(), line({ text: "x".repeat(201) })] }))
failed("a completion naming no handle at all", base({ notices: [started(), line({ handles: [] })] }))
failed("a completion naming a block nobody committed", base({ notices: [started(), line({ handles: ["blk:99"] })] }))
failed("a completion that dropped one of two committed handles", base({ notices: [started(), line()], folds: 2, committedHandles: new Set(["blk:1", "blk:2"]) }))
failed("a server-side completion claiming it was shown", base({ notices: [started(), line({ shown: true })] }))
failed("a TUI fold that reached no toast", base({ notices: [started(), line()], serverMode: false }))
failed("a TUI toast through a surface the binary does not have", base({ notices: [started(), line()], serverMode: false, toasts: [toast("client.tui.toast.show"), toast("client.tui.toast.show")] }))
failed("a TUI toast no real surface could render", base({ notices: [started(), line()], serverMode: false, toasts: [toast(), { surface: "ui.toast.show", payload: {} }] }))
failed("a second completion beyond the folds and rollups committed", base({ notices: [started(), line(), line()] }))
failed("a fold turn that announced nothing", base())
failed("two admission lines for one request", base({ notices: [started(), line()], admissions: 2 }))
failed("an admission line with no rows removed", base({ notices: [started(), line()], foldAnnouncements: 0 }))
failed("a dispatched array with no checkpoint envelope", base({ notices: [started(), line()], checkpointVisible: false }))
failed("an admission line whose shape does not hold", base({ notices: [started(), line()], announcementWellFormed: false }))
failed("an arm that folded nothing and announced nothing", base({ notices: [], folds: 0, foldTurns: 0, calls: 0 }))
failed("a stop line standing in for the completion a folding turn owes", base({ notices: [started(), stopped()] }))
failed("a stop line with no reason", base({ notices: [started(), line(), started(), stopped({ reason: undefined })] }))
failed("a stop line with no start line to answer", base({ notices: [line(), stopped()] }))
failed("more start lines than paid calls", base({ notices: [started(), started(), line()], calls: 1 }))
failed("a notice of a kind nobody defined", base({ notices: [started(), line(), { kind: "notice", detail: { kind: "fold_extra", text: "x", shown: false } }] }))
failed("a notice whose text no person could read", base({ notices: [started({ text: "x".repeat(201) }), line()] }))

// ---------------------------------------------------------------------------
// What the widening added on purpose.
// ---------------------------------------------------------------------------
strengthened(
  "a fold announced only by its completion",
  base({ notices: [line()] }),
  "the pre-change contract had one line per fold, so it could not see that a paid call owes a start line",
)
strengthened(
  "a fold announced only by its completion on a TUI host",
  base({ notices: [line()], serverMode: false, toasts: [toast()] }),
  "the start line is owed at the call, on every surface",
)

// The toast payload itself, independently of grading.
check("a toast payload with a message is well formed", toastPayloadWellFormed(toast()))
check("a toast payload with no message is not", toastPayloadWellFormed({ surface: "ui.toast.show", payload: {} }) === false)
check("a toast payload over the notice bound is not", toastPayloadWellFormed({ surface: "ui.toast.show", payload: { message: "x".repeat(201) } }) === false)

// The grader's own self-test, which is also replay condition N11o.
const selfTest = noticeGradingSelfTest()
check("the N11 notice grader still rejects the pre-change violations", selfTest.ok, selfTest.detail)

if (failures > 0) {
  console.log(`\nFAIL (${failures})`)
  process.exit(1)
}
console.log("\nPASS")
