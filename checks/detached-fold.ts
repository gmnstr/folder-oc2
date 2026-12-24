/**
 * Background folding (`detached_folds`): an admitted turn dispatches its array and
 * returns while the summary model call is still pending; the commit lands later; the
 * next turn dispatches the folded projection and writes one notice.
 *
 * Run: bun checks/detached-fold.ts
 *
 * Order is asserted, never elapsed time: the model call is held by the check and
 * released when the check says so. The stub daemon offers one fold, commits it when
 * asked, and answers the reconciliation a lost commit requires.
 */
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs"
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

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-detached-"))
const baseSettings = await readSettings(SHIPPED)
const ON = { ...baseSettings, detached_folds: 1 }
const OFF = { ...baseSettings, detached_folds: 0 }

const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const projection = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: "Two early rows condensed." }]

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// Unhandled rejections are a failure of their own, whichever scenario caused them.
let unhandled = 0
process.on("unhandledRejection", () => {
  unhandled++
})

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
function event(messages: unknown, sessionID: string) {
  return { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}
function daemonFault(code: string, detail: string): Error {
  const error: any = new Error(`${code}: ${detail}`)
  error.name = "DaemonError"
  error.code = code
  return error
}

/** A model whose calls wait until the check answers or fails them. */
function scriptedModel() {
  const pending: Array<{ resolve(v: unknown): void; reject(e: unknown): void }> = []
  const model = {
    calls: 0,
    pendingCount: () => pending.length,
    generate(): Promise<unknown> {
      model.calls++
      return new Promise((resolve, reject) => pending.push({ resolve, reject }))
    },
    answer(text: string) {
      pending.shift()?.resolve({ text })
    },
    fail(error: unknown) {
      pending.shift()?.reject(error)
    },
  }
  return model
}

/** A daemon that offers one fold while it stands and projects it once committed. */
function daemon(mode: "ok" | "refused" | "unresolved" = "ok") {
  const state = {
    committed: false,
    offering: true,
    commits: 0,
    abandons: [] as string[],
    reconciled: 0,
    call: async (request: any): Promise<any> => {
      if (request.verb === "abandon") {
        state.abandons.push(request.fold)
        state.offering = false
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      if (request.verb === "commit") {
        state.commits++
        if (mode === "unresolved") throw new Error("the socket closed before the reply")
        if (mode === "refused") throw daemonFault("refused", "the daemon would not write this summary")
        state.committed = true
        return { ...FOLD_OK, projection }
      }
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      if (request.fold_token !== undefined) {
        state.reconciled++
        return { ...base, state: "within", tokens: 300, moves: [], reconciliation: { applied: state.committed } }
      }
      if (state.committed) return { ...base, state: "within", tokens: 300, moves: [], projection }
      if (!state.offering) return { ...base, state: "within", tokens: 300, moves: [] }
      return {
        ...base,
        state: "over",
        tokens: 26_224,
        moves: [{ kind: "fold", span: ["u1", "u2"] }],
        fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows." },
      }
    },
  }
  return state
}

function harness(name: string, settings: unknown, backend: any, model: any, windowTokens = 200_000) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const notices: string[] = []
  const deps: any = {
    backend,
    ctx: { session: { context: async () => [] }, generate: { text: (input: any) => model.generate(input) } },
    options: {},
    windows: new Map([[KEY, windowTokens]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
    notify: { show: (text: string) => notices.push(text) },
  }
  return { deps, events, notices, dir }
}

function lines(path: string): Array<{ kind: string; session: string; detail: any }> {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line))
}
function foldNotices(events: any): number {
  return lines(events.status().path).filter((line) => line.kind === "notice" && line.detail.kind === "fold").length
}

const FITS = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** Let every already-queued microtask and one macrotask run. Order only, no time. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
}

// ---------------------------------------------------------------------------
// 1. The admitted turn returns while the model is still pending.
// ---------------------------------------------------------------------------
async function returnsBeforeModel(settings: unknown, label: string): Promise<boolean> {
  const model = scriptedModel()
  const backend = daemon()
  const { deps } = harness(`returns-${label}`, settings, backend, model)
  let returned = false
  const turn = handleContext(deps, event(FITS(), `ses_${label}`)).then(() => {
    returned = true
  })
  await settle()
  const before = returned
  model.answer("Two early rows condensed.")
  await turn
  await deps.detached?.running.get(`ses_${label}`)?.done
  return before
}

const earlyOn = await returnsBeforeModel(ON, "on")
check("an admitted turn returns while the summary model call is still pending (detached_folds 1)", earlyOn === true)
const earlyOff = await returnsBeforeModel(OFF, "off")
check("with detached_folds 0 the same turn waits for the model: the first case is discriminating", earlyOff === false)

// ---------------------------------------------------------------------------
// 2. The commit lands later; the next turn dispatches the folded projection once.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const backend = daemon()
  const { deps, events, notices } = harness("next-turn", ON, backend, model)
  const first = handleContext(deps, event(FITS(), "ses_next"))
  await settle()
  model.answer("Two early rows condensed.")
  await first
  await deps.detached.running.get("ses_next")?.done
  check("the commit reaches the backend once, after the turn returned", backend.commits === 1 && model.calls === 1, `commits ${backend.commits}, calls ${model.calls}`)
  check("no fold notice is written by the turn that started the fold", foldNotices(events) === 0)

  // A new row makes the request differ from the one the cache replays, as a real next turn does.
  const turn2 = event([...FITS(), user("u4", "a later row")], "ses_next")
  await handleContext(deps, turn2)
  check("the next turn dispatches the folded projection", JSON.stringify(turn2.messages).includes("Two early rows condensed."), JSON.stringify(turn2.messages).slice(0, 160))
  check("the next turn writes exactly one notice", foldNotices(events) === 1, `${foldNotices(events)}`)
  check("the completion notice is shown once", notices.filter((text) => text.startsWith("Context folded")).length === 1, ` shown`)

  await handleContext(deps, event([...FITS(), user("u4", "a later row"), user("u5", "one more row")], "ses_next"))
  check("a later turn with the same projection writes no second notice", foldNotices(events) === 1)
  check("the next turn made no model call", model.calls === 1)
}

// ---------------------------------------------------------------------------
// 3. Two turns during one pending call make one model call.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const backend = daemon()
  const { deps } = harness("two-turns", ON, backend, model)
  await handleContext(deps, event(FITS(), "ses_twice"))
  await handleContext(deps, event(FITS(), "ses_twice"))
  await settle()
  check("two turns during one pending call make one model call", model.calls === 1, `calls ${model.calls}`)
  check("the re-offered token is not abandoned while it runs", backend.abandons.length === 0, JSON.stringify(backend.abandons))
  model.answer("Two early rows condensed.")
  await deps.detached.running.get("ses_twice")?.done
}

// ---------------------------------------------------------------------------
// 4. A forced turn waits for the running call and never starts a second one.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const backend = daemon()
  const { deps } = harness("forced", ON, backend, model)
  // The admitted turn starts the background call and returns.
  await handleContext(deps, event(FITS(), "ses_forced"))
  await settle()
  check("a background fold is running before the forced turn", deps.detached?.running.get("ses_forced") !== undefined && model.calls === 1)
  // A window the host's own array does not fit, so the next turn is forced.
  deps.windows.set(KEY, 50_000)
  const forced = handleContext(deps, event(FITS(), "ses_forced")).catch((error: unknown) => error)
  await settle()
  check("the forced turn waits on the running call rather than starting one", model.calls === 1 && model.pendingCount() === 1, `calls ${model.calls}`)
  model.answer("Two early rows condensed.")
  const outcome = await forced
  await deps.detached?.running.get("ses_forced")?.done
  check("the forced turn completes after the running call settles", !(outcome instanceof Error) || outcome.name === "Refusal", String((outcome as any)?.message ?? "").slice(0, 120))
  check("a forced turn makes no second model call beside the running one", model.calls === 1, `calls ${model.calls}`)
}

// ---------------------------------------------------------------------------
// 5. Failures leave the next turn working.
// ---------------------------------------------------------------------------
async function failureCase(label: string, run: (model: any) => void | Promise<void>, mode: "ok" | "refused" | "unresolved" = "ok") {
  const model = scriptedModel()
  const backend = daemon(mode)
  const { deps, events } = harness(`fail-${label}`, ON, backend, model)
  await handleContext(deps, event(FITS(), `ses_${label}`))
  await settle()
  await run(model)
  await deps.detached?.running.get(`ses_${label}`)?.done
  let nextOk = true
  let detail = ""
  try {
    await handleContext(deps, event(FITS(), `ses_${label}`))
  } catch (error: any) {
    nextOk = error?.name === "Refusal" && error?.code === "commit_unresolved" && mode === "unresolved"
    detail = String(error?.code ?? error?.message ?? error)
  }
  check(`${label}: the next turn still works`, nextOk, detail)
  return { backend, events, model }
}

{
  const r = await failureCase("model-failure", (model) => model.fail(new Error("provider returned 500")))
  check("model failure: the proposal is abandoned, not committed", r.backend.commits === 0 && r.backend.abandons.length === 1)
}
{
  const r = await failureCase("empty", async (model) => {
    // An empty answer is asked about once more before the fold is given up.
    model.answer("")
    await settle()
    model.answer("")
  })
  check("empty answer: abandoned as empty", r.backend.abandons.length === 1 && r.backend.commits === 0)
  check("empty answer: asked twice, never a third time", r.model.calls === 2, `calls ${r.model.calls}`)
}
{
  const r = await failureCase("refusal", (model) => model.answer("Two early rows condensed."), "refused")
  check("refusal: the daemon refused the commit and nothing is abandoned back to it", r.backend.commits === 1 && r.backend.abandons.length === 0)
}
{
  const r = await failureCase("unresolved", (model) => model.answer("Two early rows condensed."), "unresolved")
  check("unresolved commit: the next sync reconciles it first", r.backend.reconciled >= 1, `reconciled ${r.backend.reconciled}`)
}

// ---------------------------------------------------------------------------
// 6. Two sessions do not block each other.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const backend = daemon()
  const { deps } = harness("two-sessions", ON, backend, model)
  await handleContext(deps, event(FITS(), "ses_one"))
  await handleContext(deps, event(FITS(), "ses_two"))
  await settle()
  check("two sessions each start their own background call", model.calls === 2 && model.pendingCount() === 2, `calls ${model.calls}`)
  model.answer("one")
  model.answer("two")
  await deps.detached.running.get("ses_one")?.done
  await deps.detached.running.get("ses_two")?.done
}

// ---------------------------------------------------------------------------
// 7. Dispose with a pending call: no new folds, nothing thrown into the host.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const backend = daemon()
  const { deps } = harness("dispose", ON, backend, model)
  await handleContext(deps, event(FITS(), "ses_dispose"))
  await settle()
  deps.detached.stopped = true
  await handleContext(deps, event(FITS(), "ses_other"))
  await settle()
  check("after dispose no new background fold starts", model.calls === 1, `calls ${model.calls}`)
  model.fail(new Error("the process is stopping"))
  await deps.detached.running.get("ses_dispose")?.done
  await settle()
  check("dispose with a pending call leaves no unhandled rejection", unhandled === 0, `${unhandled}`)
}

console.log(failures === 0 ? "all detached-fold checks passed" : `${failures} detached-fold check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
