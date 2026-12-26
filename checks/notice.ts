/**
 * The fold notice: one line per turn that actually folded, recorded for the event
 * log and, where the evaluation has a chat surface, shown as a toast.
 *
 * Run: bun checks/notice.ts
 *
 * The defect these pin: a fold changed what the model saw and said nothing about
 * it. The projection carries the retained material and a handle, not the row count
 * or the size either side; the 4203 session folded four times with no visible
 * account of any of them. The requirement is both audiences — the agent through the
 * projection and the log, the human through the host's chat surface.
 *
 * The interface, measured in the installed 2.2.5 binary rather than assumed:
 * `/app/dist/opencode-linux-x64/bin/opencode` contains no `showToast` at all
 * (`grep -a -c showToast` → 0). The chat surface is the TUI-process plugin API's
 * `ui.toast.show({title?, message, variant?, duration?, sessionID?})` (byte
 * 170448482), and `tui.toast.show` is the TUI command it runs through (byte
 * 167653913). The server-side plugin context is a whitelist with no `ui` and no
 * `client`, so the notice is *recorded* there and *shown* by the TUI-process
 * evaluation of the same plugin. A check that requires a toast from a server-only
 * fake is asserting a member the host does not have.
 */
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext, EventLog } = (await import("../plugin/index.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")
let noticeModule: any = null
try {
  noticeModule = await import("../plugin/notice.ts")
} catch {
  noticeModule = null // the pre-notice tree: every notice assertion below fails, by design
}

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-notice-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

type Line = { seq: number; ts: string; kind: string; session: string; detail: Record<string, unknown> }

function lines(path: string): Line[] {
  if (!existsSync(path)) return []
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Line)
}

const settings = await readSettings(SHIPPED)
const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

const body = "lorem ipsum dolor sit amet ".repeat(1_850) // ≈ 13,112 daemon tokens
function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}

const projection = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: "Two early rows condensed." }]

/** A daemon that offers one fold and, once committed, projects it. */
function foldingDaemon() {
  const syncs: any[] = []
  const commits: any[] = []
  return {
    syncs,
    commits,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        // The real commit reply carries the projection it wrote; that is where the
        // block handle the notice names comes from.
        return { ...FOLD_OK, projection }
      }
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      syncs.push(JSON.parse(JSON.stringify(request)))
      const first = syncs.length === 1
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: first ? "over" : "within",
        tokens: first ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: first ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(first
          ? { fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows." } }
          : { projection }),
        terminal: { kind: "within" },
      }
    },
  }
}

/** A daemon that never folds: every sync is `within` with nothing to project. */
function quietDaemon() {
  return {
    async call(request: any) {
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: 300,
        target_tokens: Number(request.target_tokens),
        moves: [],
        terminal: { kind: "within" },
      }
    },
  }
}

function harness(stateDir: string, backend: any, notify: any) {
  const events = EventLog.open(stateDir)
  return {
    events,
    deps: {
      backend,
      ctx: {
        session: { context: async () => [] },
        generate: { text: async () => ({ text: "condensed record" }) },
      },
      options: {},
      windows: new Map([[KEY, 200_000]]),
      settings,
      requests: new Map(),
      calibration: new Map(),
      unresolved: new Map(),
      enabled: true,
      events,
      ...(notify === undefined ? {} : { notify }),
    },
  }
}

function event(messages: unknown, sessionID: string) {
  return { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}

function fakeChat() {
  const shown: Array<{ text: string; sessionID?: string }> = []
  return {
    shown,
    notifier: {
      show(text: string, sessionID?: string) {
        shown.push({ text, ...(sessionID === undefined ? {} : { sessionID }) })
      },
    },
  }
}

// ---------------------------------------------------------------------------
// 1: the text. One line, the numbers, the handle; a long fold names what fits.
// ---------------------------------------------------------------------------
{
  const text = noticeModule?.foldNoticeText
  const one = typeof text === "function" ? text({ sessionID: "ses_a", rows: 1, before: 49_233, after: 283, handles: ["blk:7"] }) : ""
  check(
    "one row reads as one line with the row count, both estimates and the handle",
    one === "Context folded: 1 row removed, estimated 49233 → 283 tokens, checkpoint blk:7.",
    JSON.stringify(one),
  )
  const two = typeof text === "function" ? text({ sessionID: "ses_a", rows: 2, before: 26_224, after: 300, handles: ["blk:1", "blk:2"] }) : ""
  check("two handles are both named", two.includes("checkpoints blk:1, blk:2"), JSON.stringify(two))
  const many = typeof text === "function" ? text({ sessionID: "ses_a", rows: 3, before: 26_224, after: 300, handles: ["blk:1", "blk:2", "blk:3", "blk:4", "blk:5"] }) : ""
  check(
    "a long handle list stays inside the event log's 120-character string cap",
    many.length <= 120 && many.includes("and 3 more"),
    `${many.length} chars: ${JSON.stringify(many)}`,
  )
}

// ---------------------------------------------------------------------------
// 2: a real fold, through the hook, with a chat surface present.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "toast")
  mkdirSync(dir, { recursive: true })
  const chat = fakeChat()
  const { deps, events } = harness(dir, foldingDaemon(), chat.notifier)
  const messages = [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]
  await handleContext(deps, event(messages, "ses_notice"))

  const notices = lines(events.status().path).filter((line) => line.kind === "notice")
  check(
    "a fold writes a start line and a completion line, and nothing else",
    notices.length === 2 && notices[0]?.detail.kind === "fold_start" && notices[1]?.detail.kind === "fold",
    JSON.stringify(notices.map((line) => line.detail.kind)),
  )
  const start = notices[0]?.detail ?? {}
  check(
    "the start line is the one constant sentence, written before the fold finished",
    start.text === "Folding context…" && start.shown === true && (notices[0]?.seq ?? 0) < (notices[1]?.seq ?? 0),
    JSON.stringify(start),
  )
  const detail = notices[1]?.detail ?? {}
  check(
    "the event carries the fold's rows, estimates, handles and whether it was shown",
    detail.kind === "fold" &&
      detail.rows === 2 &&
      typeof detail.before === "number" &&
      detail.before > 0 &&
      typeof detail.after === "number" &&
      detail.after > 0 &&
      detail.after < detail.before &&
      JSON.stringify(detail.handles) === JSON.stringify(["blk:7"]) &&
      detail.shown === true,
    JSON.stringify(detail),
  )
  check(
    "the event's text is the one-line notice, with the commit's own block handle",
    detail.text === `Context folded: 2 rows removed, estimated ${detail.before} → ${detail.after} tokens, checkpoint blk:7.`,
    JSON.stringify(detail.text),
  )
  check("the notice is addressed to the session it happened in", notices[1]?.session === "ses_notice" && notices[0]?.session === "ses_notice", `${String(notices[0]?.session)}, ${String(notices[1]?.session)}`)
  check(
    "the chat surface is called once per line, start then completion, in that order",
    chat.shown.length === 2 &&
      chat.shown[0].text === "Folding context…" &&
      chat.shown[1].text === detail.text &&
      chat.shown.every((entry) => entry.sessionID === "ses_notice"),
    JSON.stringify(chat.shown),
  )
  check("the toast body stays a one-liner", chat.shown.every((entry) => entry.text.length <= 200 && !entry.text.includes("\n")))
}

// ---------------------------------------------------------------------------
// 3: a turn that folds nothing says nothing — no per-sync traffic.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "quiet")
  mkdirSync(dir, { recursive: true })
  const chat = fakeChat()
  const { deps, events } = harness(dir, quietDaemon(), chat.notifier)
  await handleContext(deps, event([user("u1", "short")], "ses_quiet"))
  const notices = lines(events.status().path).filter((line) => line.kind === "notice")
  check("a turn that folded nothing writes no notice", notices.length === 0, `${notices.length}`)
  check("and shows no toast", chat.shown.length === 0, `${chat.shown.length}`)
}

// ---------------------------------------------------------------------------
// 4: no chat surface (the server-side evaluation) records the notice as unshown
// rather than pretending a human saw it.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "server")
  mkdirSync(dir, { recursive: true })
  const { deps, events } = harness(dir, foldingDaemon(), null)
  await handleContext(deps, event([user("u1", body), user("u2", body), user("u3", "left behind")], "ses_server"))
  const notices = lines(events.status().path).filter((line) => line.kind === "notice")
  check("a fold with no chat surface still records both lines", notices.length === 2, `${notices.length}`)
  check("and says neither was shown", notices.length === 2 && notices.every((line) => line.detail.shown === false), JSON.stringify(notices.map((line) => line.detail.shown)))
}

// ---------------------------------------------------------------------------
// 5: the member G9's fake host exposes is not the host's member. A context with
// `client.tui.showToast` therefore shows nothing through `chatNotifier`, which
// probes the surface the binary actually has (`ui.toast.show`).
// ---------------------------------------------------------------------------
{
  const dir = join(root, "showtoast")
  mkdirSync(dir, { recursive: true })
  const calls: unknown[] = []
  const fictional = { client: { tui: { showToast: (...args: unknown[]) => calls.push(args) } }, ui: undefined as any }
  const notifier = noticeModule?.chatNotifier ? noticeModule.chatNotifier(fictional) : null
  check("a context with only client.tui.showToast yields no chat surface", notifier === null, notifier === null ? "" : "a notifier was built")
  const real = fakeChat()
  const realNotifier = noticeModule?.chatNotifier ? noticeModule.chatNotifier({ ui: { toast: real.notifier } }) : null
  realNotifier?.show("probe")
  // The host member takes an object; the shim's notifier adapts a plain text call to it.
  check(
    "a context with ui.toast.show yields one, and it is called through its owner",
    real.shown.length === 1 && (real.shown[0].text as any)?.message === "probe" && (real.shown[0].text as any)?.variant === "info",
    JSON.stringify(real.shown),
  )
  check("the fictional member was never called", calls.length === 0, `${calls.length}`)
}

// ---------------------------------------------------------------------------
// 6: the TUI-side reader. It starts at the end of the log (a TUI loading
// mid-session must not replay every fold the session ever made), reports each new
// notice once, and never reports the same seq twice.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "watch")
  mkdirSync(dir, { recursive: true })
  const path = join(dir, "plugin-events.jsonl")
  writeFileSync(
    path,
    `${JSON.stringify({ seq: 1, ts: new Date().toISOString(), kind: "notice", session: "ses_old", detail: { kind: "fold", text: "old notice", rows: 1, before: 10, after: 5, handles: ["blk:1"], shown: false } })}\n`,
  )
  const chat = fakeChat()
  const stop = noticeModule?.watchNotices ? noticeModule.watchNotices(path, chat.notifier, 10) : () => undefined
  await Bun.sleep(40)
  check("the watcher does not replay notices written before it started", chat.shown.length === 0, JSON.stringify(chat.shown))
  appendFileSync(
    path,
    `${JSON.stringify({ seq: 2, ts: new Date().toISOString(), kind: "notice", session: "ses_new", detail: { kind: "fold", text: "new notice", rows: 2, before: 20, after: 6, handles: ["blk:2"], shown: false } })}\n`,
  )
  await Bun.sleep(80)
  check("it reports a newly appended notice once", chat.shown.length === 1 && chat.shown[0].text === "new notice" && chat.shown[0].sessionID === "ses_new", JSON.stringify(chat.shown))
  await Bun.sleep(60)
  check("and does not report it again", chat.shown.length === 1, JSON.stringify(chat.shown))
  stop()
  // A partial final line is not a notice: the writer may be mid-append.
  const cursor = { offset: 0, seen: [] as number[] }
  appendFileSync(path, `{"seq": 3, "kind": "notice", "session": "ses_x", "detail": {"kind": "fold", "text": "half`)
  const partial = noticeModule?.readNotices ? noticeModule.readNotices(path, cursor) : []
  check("a half-written line is left for the next pass", partial.every((entry: any) => entry.text !== "half"), JSON.stringify(partial.map((entry: any) => entry.text)))
  appendFileSync(path, `"}}\n`)
  const complete = noticeModule?.readNotices ? noticeModule.readNotices(path, cursor) : []
  check("and read once it is complete", complete.some((entry: any) => entry.text === "half"), JSON.stringify(complete.map((entry: any) => entry.text)))
}

// ---------------------------------------------------------------------------
// 7: the model gets the same account. The checkpoint envelope's notice is
// operator-owned and says what a record is; the fold that produced it was an
// event the agent had no description of. The account is its own line, so the
// frame's wording is untouched and the counts match the chat notice.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "model")
  mkdirSync(dir, { recursive: true })
  const chat = fakeChat()
  const { deps, events } = harness(dir, foldingDaemon(), chat.notifier)
  const messages = [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]
  const turn = event(messages, "ses_model")
  await handleContext(deps, turn)

  const dispatched = (turn as unknown as { messages?: Array<Record<string, any>> }).messages ?? []
  const text = dispatched
    .map((message) =>
      Array.isArray(message?.content)
        ? message.content.map((part: any) => String(part?.text ?? "")).join("\n")
        : String(message?.content ?? ""),
    )
    .join("\n")
  const notices = lines(events.status().path).filter((line) => line.kind === "notice")
  const detail = notices.find((line) => line.detail.kind === "fold")?.detail ?? {}
  // The account states the estimate of the placed array, so its "after" counts the
  // envelope and the account line itself; the chat notice reports the same placed
  // array, so the two agree exactly.
  check(
    "the model is told what the projection replaced, with both estimates",
    text.includes(`This projection replaced 2 rows: estimated ${detail.before} → ${detail.after} tokens.`),
    text.slice(0, 1200),
  )
  check(
    "the account is stated once, not once per record",
    text.split("This projection replaced").length - 1 === 1,
    String(text.split("This projection replaced").length - 1),
  )
  check(
    "and it did not reword the operator-owned notice",
    text.includes("Condensed record of earlier conversation, generated automatically.") &&
      (text.match(/<conversation-checkpoint /g) ?? []).length === 1 &&
      (text.match(/<\/conversation-checkpoint>/g) ?? []).length === 1,
    text.slice(0, 400),
  )
  check(
    "the chat notice and the model account carry the same numbers",
    chat.shown.length === 2 && text.includes(`estimated ${detail.before} → ${detail.after}`) && (chat.shown[1]?.text ?? "").includes(`estimated ${detail.before} → ${detail.after}`),
    JSON.stringify(chat.shown),
  )
}

// ---------------------------------------------------------------------------
// 8. Why the start line exists and what a stop line owes. The start line is
// written at the model call itself, so its presence means a paid request was
// made — a turn that never reached the model says nothing at all. Every way a
// fold can end without a commit gets a truthful ending of its own, and none of
// them may wear the completion wording, carry the provider's error text, the
// prompt, the summary, or a fabricated conversation message.
// ---------------------------------------------------------------------------
const SECRET = "sk-live-SECRET-abc"
const PROMPT_WORDS = "Condense the two rows."
const SUMMARY_WORDS = "condensed record"

function noticeLines(events: any): Line[] {
  return lines(events.status().path).filter((line) => line.kind === "notice")
}
function noticeKinds(events: any): string {
  return noticeLines(events)
    .map((line) => String(line.detail.kind))
    .join(",")
}
function noticeTexts(events: any): string[] {
  return noticeLines(events).map((line) => String(line.detail.text ?? ""))
}
async function turnThrough(
  dir: string,
  backend: any,
  notify: unknown,
  sessionID: string,
  tune?: (deps: any) => void,
): Promise<{ events: any; deps: any; turn: any; error: any }> {
  mkdirSync(dir, { recursive: true })
  const { events, deps } = harness(dir, backend, notify)
  tune?.(deps)
  const messages = [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]
  const turn = event(messages, sessionID)
  let error: any = null
  try {
    await handleContext(deps, turn)
  } catch (caught) {
    error = caught
  }
  return { events, deps, turn, error }
}
async function captureErrors<T>(run: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const original = console.error
  const lines: string[] = []
  console.error = (...args: unknown[]) => { lines.push(args.map(String).join(" ")) }
  try {
    return { value: await run(), lines }
  } finally {
    console.error = original
  }
}
function daemonFault(code: string, detail: string): Error {
  const error: any = new Error(`${code}: ${detail}`)
  error.name = "DaemonError"
  error.code = code
  return error
}
function commitFails(fault: unknown) {
  const inner = foldingDaemon()
  return {
    async call(request: any) {
      if (request?.verb === "commit") throw fault
      return inner.call(request)
    },
  }
}

for (const fault of [daemonFault("commit_unresolved", SECRET), new Error(SECRET)]) {
  const sessionID = `ses_unresolved_${fault.name}`
  const run = await turnThrough(join(root, `unresolved-secret-${fault.name}`), commitFails(fault), undefined, sessionID)
  const eventLines = lines(run.events.status().path)
  const unmanaged = eventLines.filter((line) => line.kind === "unmanaged")
  const hostRows = (run.turn.messages as Array<{ id: string }>).map((row) => row.id)
  check(
    "an unresolved fitting commit never carries daemon error details",
    run.error === null &&
      run.deps.unresolved.get(sessionID)?.fold_token === "f1" &&
      JSON.stringify(hostRows) === JSON.stringify(["u1", "u2", "u3"]) &&
      unmanaged.length === 1 &&
      unmanaged[0]?.detail.kind === "unreconciled_commit" &&
      unmanaged[0]?.detail.fold_token === "f1" &&
      unmanaged[0]?.detail.dispatch === "host" &&
      !JSON.stringify(eventLines).includes(SECRET) &&
      !JSON.stringify(run.turn).includes(SECRET) &&
      !JSON.stringify(run.error?.evidence ?? {}).includes(SECRET),
    JSON.stringify({ error: run.error?.code ?? null, unresolved: run.deps.unresolved.get(sessionID)?.fold_token ?? null, unmanaged: unmanaged.map((line) => line.detail) }),
  )
}

{
  let first = true
  const inner = quietDaemon()
  const backend = { async call(request: any) {
    if (first && request?.verb === "sync") {
      first = false
      throw daemonFault("resync", `resync body ${SECRET}`)
    }
    return inner.call(request)
  } }
  const run = await turnThrough(join(root, "resync-secret"), backend, fakeChat().notifier, "ses_resync_secret")
  const recorded = lines(run.events.status().path).filter((line) => line.kind === "resync")
  check("resync event omits untrusted body", recorded.length === 1 && !JSON.stringify(recorded).includes(SECRET), JSON.stringify(recorded))
}

{
  const inner = foldingDaemon()
  const backend = { async call(request: any) {
    if (request?.verb === "abandon") throw new Error(`abandon body ${SECRET}`)
    return inner.call(request)
  } }
  const captured = await captureErrors(() => turnThrough(join(root, "abandon-secret"), backend, fakeChat().notifier, "ses_abandon_secret", (deps) => {
    deps.ctx.generate.text = async () => { throw new Error("provider failed") }
  }))
  check("abandon failure logs no daemon body", captured.lines.some((s) => s.includes("abandon failed")) && captured.lines.every((s) => !s.includes(SECRET)), JSON.stringify(captured.lines))
}

{
  const chat = fakeChat()
  const fault = new Error(`provider.rate-limit: 429 upstream said ${SECRET} while condensing`)
  const captured = await captureErrors(() => turnThrough(join(root, "stop-failed"), foldingDaemon(), chat.notifier, "ses_failed", (deps) => {
    deps.ctx.generate.text = async () => {
      throw fault
    }
  }))
  const run = captured.value
  check("provider error logs identify the class without exposing the body", captured.lines.some((s) => s.includes("provider.rate-limit")) && captured.lines.every((s) => !s.includes(SECRET) && !s.includes("429 upstream said")), JSON.stringify(captured.lines))
  check(
    "a failed model call is not reported as a fold",
    noticeKinds(run.events) === "fold_start,fold_stopped",
    noticeKinds(run.events),
  )
  check(
    "the stop line names the failure class and nothing else",
    noticeTexts(run.events)[1] === "Context folding stopped: the summary model failed (provider.rate-limit).",
    JSON.stringify(noticeTexts(run.events)),
  )
  const texts = noticeTexts(run.events)
  check(
    "no notice carries the provider's words, the prompt or the summary",
    texts.length === 2 &&
      texts.every(
        (text) =>
          !text.includes(SECRET) &&
          !text.includes("429") &&
          !text.includes(PROMPT_WORDS) &&
          !text.includes(SUMMARY_WORDS) &&
          !text.includes("lorem ipsum"),
      ),
    JSON.stringify(texts),
  )
  check(
    "the conversation was shown the start and then the stop, in that order",
    chat.shown.length === 2 && chat.shown[0]?.text === "Folding context…" && chat.shown[1]?.text === texts[1],
    JSON.stringify(chat.shown),
  )
  check(
    "the turn neither threw nor wrote the notice into the conversation",
    run.error === null && !JSON.stringify(run.turn?.messages ?? []).includes("Folding context"),
    `${run.error} ${JSON.stringify(run.turn?.messages ?? []).includes("Folding context")}`,
  )
}

{
  const chat = fakeChat()
  const run = await turnThrough(
    join(root, "stop-timeout"),
    foldingDaemon(),
    chat.notifier,
    "ses_timeout",
    (deps) => {
      deps.settings = { ...settings, summariser_timeout_ms: 25 }
      deps.ctx.generate.text = () => new Promise(() => {})
    },
  )
  check(
    "a model that never answers ends as unanswered, not as a fold",
    noticeKinds(run.events) === "fold_start,fold_stopped" &&
      noticeTexts(run.events)[1] === "Context folding stopped: the summary model did not answer in time.",
    JSON.stringify(noticeTexts(run.events)),
  )
  check(
    "and the timeout is not dressed up as a provider failure",
    noticeTexts(run.events).length === 2 && !noticeTexts(run.events).some((text) => text.includes("failed")),
    JSON.stringify(noticeTexts(run.events)),
  )
}

{
  const chat = fakeChat()
  const run = await turnThrough(join(root, "stop-empty"), foldingDaemon(), chat.notifier, "ses_empty", (deps) => {
    deps.ctx.generate.text = async () => ({ text: "   \n\t " })
  })
  check(
    "an empty summary is its own ending, not a fold",
    noticeTexts(run.events)[1] === "Context folding stopped: the summary model returned no text.",
    JSON.stringify(noticeTexts(run.events)),
  )
}

{
  const chat = fakeChat()
  const captured = await captureErrors(() => turnThrough(
    join(root, "stop-refused"),
    commitFails(daemonFault("commit_refused", `the daemon would not write it (${SECRET})`)),
    chat.notifier,
    "ses_refused",
  ))
  const run = captured.value
  check("commit refusal logs omit the daemon error body", captured.lines.some((s) => s.includes("daemon refused the commit")) && captured.lines.every((s) => !s.includes(SECRET) && !s.includes("daemon would not write it")), JSON.stringify(captured.lines))
  check(
    "a daemon that refuses the commit ends the fold by saying so",
    noticeTexts(run.events)[1] === "Context folding stopped: the daemon refused the commit.",
    JSON.stringify(noticeTexts(run.events)),
  )
  check(
    "and the refusal's own words stay out of the notice",
    noticeTexts(run.events).length === 2 &&
      noticeTexts(run.events).every((text) => !text.includes(SECRET) && !text.includes("daemon would not write it")),
    JSON.stringify(noticeTexts(run.events)),
  )
}

{
  const chat = fakeChat()
  const run = await turnThrough(
    join(root, "stop-unconfirmed"),
    commitFails(daemonFault("commit_unresolved", "the daemon restarted before it wrote the block")),
    chat.notifier,
    "ses_unconfirmed",
  )
  check(
    "a commit whose answer never arrived says the outcome is unknown",
    noticeTexts(run.events)[1] === "Context folding stopped: whether the fold landed is unknown.",
    JSON.stringify(noticeTexts(run.events)),
  )
  check(
    "and the fitting turn dispatches the host rows once rather than pretending it settled",
    run.error === null &&
      JSON.stringify((run.turn.messages as Array<{ id: string }>).map((row) => row.id)) === JSON.stringify(["u1", "u2", "u3"]) &&
      run.deps.unresolved.get("ses_unconfirmed")?.fold_token === "f1" &&
      lines(run.events.status().path).filter((line) => line.kind === "unmanaged" && line.detail.kind === "unreconciled_commit" && line.detail.fold_token === "f1" && line.detail.dispatch === "host").length === 1,
    JSON.stringify({ error: run.error?.code ?? null, rows: (run.turn.messages as Array<{ id: string }>).map((row) => row.id), unresolved: run.deps.unresolved.get("ses_unconfirmed")?.fold_token ?? null }),
  )
}

{
  const chat = fakeChat()
  let syncs = 0
  const backend = {
    async call(request: any) {
      if (request?.verb === "commit") return { ...FOLD_OK }
      if (request?.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      syncs += 1
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "over",
        tokens: 26_224,
        target_tokens: Number(request?.target_tokens),
        moves: [{ kind: "fold", span: ["u1", "u2"] }],
        fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: PROMPT_WORDS },
        terminal: { kind: "within" },
      }
    },
  }
  const run = await turnThrough(join(root, "stop-not-used"), backend, chat.notifier, "ses_not_used")
  check(
    "a commit the turn could not use is not reported as a fold",
    noticeTexts(run.events)[1] === "Context folding stopped: the fold was committed but not used for this request.",
    JSON.stringify(noticeTexts(run.events)),
  )
  check(
    "and the loop does not go back to the model for the same span again",
    syncs > 1 && noticeLines(run.events).length === 2,
    `${syncs} syncs, ${noticeLines(run.events).length} notice lines, ${run.error?.code ?? "no refusal"}`,
  )
}

// ---------------------------------------------------------------------------
// 9. The conversation-surface observer. The TUI tails the event log, so it sees
// whatever the hook wrote: a start line at each model call, a stop line when a
// fold did not land, the completion when it did — each routed to its session,
// and nothing replayed from before the observer attached.
// ---------------------------------------------------------------------------
{
  const dir = join(root, "watch-kinds")
  mkdirSync(dir, { recursive: true })
  const path = join(dir, "events.jsonl")
  const chat = fakeChat()
  const write = (seq: number, session: string, kind: string, text: string) =>
    appendFileSync(
      path,
      `${JSON.stringify({ seq, ts: new Date().toISOString(), kind: "notice", session, detail: { kind, text, shown: true } })}\n`,
    )
  write(1, "ses_a", "fold", "An older fold the observer must not replay.")
  const stopWatch = typeof noticeModule?.watchNotices === "function" ? noticeModule.watchNotices(path, chat.notifier, 10) : () => {}
  write(2, "ses_a", "fold_start", "Folding context…")
  write(3, "ses_b", "fold_start", "Folding context…")
  write(4, "ses_a", "fold_stopped", "Context folding stopped: the summary model did not answer in time.")
  write(5, "ses_a", "fold", "Context folded: 2 rows removed, estimated 100 → 50 tokens.")
  write(6, "ses_a", "fold_extra", "not a fold line this build knows")
  await new Promise((done) => setTimeout(done, 80))
  stopWatch()
  const shape = (text: string) =>
    text.includes("Folding context…") ? "start" : text.includes("stopped") ? "stopped" : "fold"
  check(
    "the observer is shown the start and the stop, not only the completion",
    chat.shown.map((entry) => shape(entry.text)).join(",") === "start,start,stopped,fold",
    JSON.stringify(chat.shown),
  )
  check(
    "each line reaches the session it belongs to",
    chat.shown.map((entry) => entry.sessionID).join(",") === "ses_a,ses_b,ses_a,ses_a",
    JSON.stringify(chat.shown),
  )
}

// ---------------------------------------------------------------------------
// 10. A turn that has already committed a fold will not start a second model
// call even when the next sync offers another span: it says once that the
// committed fold was not used, finishes the turn once, and dispatches the
// fitting host rows unchanged (the committed-fold guard, a1328a0).
// ---------------------------------------------------------------------------
{
  const chat = fakeChat()
  let syncs = 0
  let commits = 0
  const backend = {
    async call(request: any) {
      if (request?.verb === "commit") {
        commits += 1
        return commits === 1
          ? { ...FOLD_OK }
          : {
              ...FOLD_OK,
              projection: [{ kind: "summary", block: 8, at: "u3", covers: ["u3", "u4"], text: "Two later rows condensed." }],
            }
      }
      if (request?.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      syncs += 1
      const later = syncs >= 2
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "over",
        tokens: 26_224,
        target_tokens: Number(request?.target_tokens),
        moves: [{ kind: "fold", span: later ? ["u3", "u4"] : ["u1", "u2"] }],
        fold: later
          ? { token: "f2", sources: ["u3", "u4"], span: ["u3", "u4"], prompt: "Condense the two later rows." }
          : { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: PROMPT_WORDS },
        terminal: { kind: "within" },
      }
    },
  }
  const dir = join(root, "multi-fold")
  mkdirSync(dir, { recursive: true })
  const { deps, events } = harness(dir, backend, chat.notifier)
  const turn = event(
    [
      user("u1", body),
      user("u2", body),
      user("u3", body),
      user("u4", body),
      user("u5", "the row the fold leaves behind"),
    ],
    "ses_multi",
  )
  let error: any = null
  try {
    await handleContext(deps, turn)
  } catch (caught) {
    error = caught
  }
  const starts = noticeLines(events).filter((line) => line.detail.kind === "fold_start")
  const completions = noticeLines(events).filter((line) => line.detail.kind === "fold")
  const stops = noticeLines(events).filter((line) => line.detail.kind === "fold_stopped")
  check(
    "a committed fold is named once even when the next sync offers another",
    commits === 1 && syncs >= 2 && starts.length === 1 && completions.length === 0 && stops.length === 1,
    `${commits} commits, ${starts.length} start, ${completions.length} completion, ${stops.length} stop — ${error?.code ?? "no refusal"}`,
  )
  check(
    "and the turn says the committed fold was not used instead of claiming a second fold",
    noticeTexts(events)[1] === "Context folding stopped: the fold was committed but not used for this request." &&
      noticeLines(events).length === 2 &&
      error === null &&
      JSON.stringify((turn.messages as Array<{ id: string }>).map((row) => row.id)) === JSON.stringify(["u1", "u2", "u3", "u4", "u5"]),
    JSON.stringify({ notices: noticeLines(events).map((line) => line.detail.text), error: error?.code ?? null, rows: (turn.messages as Array<{ id: string }>).map((row) => row.id) }),
  )
  check(
    "and no second fold reaches the model after the commit",
    starts.length === 1 && completions.length === 0 && syncs >= 2,
    `${syncs} syncs, ${starts.length} start, ${completions.length} completion`,
  )
}

if (failures > 0) {
  console.log(`\nFAIL (${failures})`)
  process.exit(1)
}
console.log("\nPASS")
