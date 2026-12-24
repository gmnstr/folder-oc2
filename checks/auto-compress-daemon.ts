// The ledger-backed fold, as the plugin actually takes it — and the summariser it spares.
//
// Run: bun checks/auto-compress-daemon.ts
//
// `settings.auto_compression` selects *who writes* a fold's replacement. This check drives
// the real `handleContext` with a daemon that states `span_facts` (project/src/main.rs
// `Session::span_facts`) and a real ledger store, and counts every call the plugin makes to
// the summary model. The observation that would fail without the seam: with the switch on
// and a span the ledger covers, `generateCalls` is 0 and the committed text is the
// renderer's; with the switch on and any precondition missing, `generateCalls` is 1 and the
// committed text is the model's, with the resolver's own reason on the record.
//
// The instrument is the stub summariser itself, not the code path: `ctx.generate.text` and
// `ctx.experimental.generate.text` are the only two places plugin/index.ts reads a model
// answer (`plugin/index.ts:485`), and both increment the same counter here.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readFileSync } from "node:fs"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext, parseSettings } = (await import("../plugin/index.ts")) as {
  handleContext(deps: any, event: any): Promise<void>
  parseSettings(value: unknown): any
}

const CANONICAL = JSON.parse(readFileSync(join(import.meta.dir, "..", "project", "settings-v3.json"), "utf8"))

const KEY = "anthropic/claude-opus-4-6"
const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 4_000, output: 1_024 } }
// `inputBudget` is 2,464 tokens with these, which the 12,000-character row below exceeds:
// the turn therefore runs in an over-budget arm, the only arms that act on `over` replies.
const SMALL = { output_reserve_floor: 1_024, admission_margin: 512, output_floor_tokens: 512 }

let failures = 0
let passed = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (ok) passed++
  else failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** The canonical settings, with the switch and the small window applied. */
function settings(auto: 0 | 1, extra: Record<string, unknown> = {}): any {
  return parseSettings({ ...clone(CANONICAL), ...SMALL, auto_compression: auto, ...extra })
}

const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const assistant = (id: string, text: string) => ({ id, role: "assistant", content: [{ type: "text", text }] })
const rowsOf = (messages: ReadonlyArray<any>) =>
  messages.map((message) => ({ id: message.id, type: message.role === "assistant" ? "assistant" : "user", raw: message }))

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const CONDENSED = "condensed record"

// --- the ledger the host reads -------------------------------------------------------

// This run's own store root. Removed on every exit path, including a failing
// assertion, because the check exits through process.exit(1).
const STORES = mkdtempSync(join(tmpdir(), "folder-oc2-auto-compress-"))
process.on("exit", () => rmSync(STORES, { recursive: true, force: true }))

interface Rec {
  seq: number
  item: string
  type: string
  data: Record<string, unknown>
}

const TS = "2026-12-01T00:00:00.000Z"
const ACTOR = "agent:implement@ses_check"

/** A store the reader accepts: `events.jsonl` with every field the record grammar wants. */
function store(records: ReadonlyArray<Rec>): string {
  const dir = join(STORES, `s${Math.random().toString(16).slice(2, 10)}`)
  mkdirSync(dir, { recursive: true })
  let prev: string | null = null
  const lines = records.map((record, index) => {
    const hash = index.toString(16).padStart(64, "0")
    const line = JSON.stringify({
      seq: record.seq,
      ts: TS,
      actor: ACTOR,
      item: record.item,
      type: record.type,
      prev,
      data: record.data,
      hash,
    })
    prev = hash
    return line
  })
  writeFileSync(join(dir, "events.jsonl"), `${lines.join("\n")}\n`)
  return dir
}

/** An item the resolver accepts: claimed, then done, so nothing is open and nothing is unknown. */
const SETTLED: ReadonlyArray<Rec> = [
  { seq: 1, item: "task-x", type: "claim", data: { path: "src/leaf.ts" } },
  { seq: 3, item: "task-x", type: "done", data: { summary: "the leaf renderer clips at the row budget" } },
]

const CITES = "the leaf renderer clips rows at `ref=task-x#3`, so the budget holds."

/** The facts block the daemon states for a clear, covered span (`Session::span_facts`). */
const CLEAR = {
  span: "u1..a1",
  turns: 2,
  uncovered: { observed: [] as string[] },
  links: { unobservable: "the daemon does not read the ledger store: which records these rows cite is the host's reading" },
  tail: { observed: "clear" },
  floor: { observed: "clear" },
}

/** The one proposal the daemon makes of these two rows, with the facts block attached. */
function fold(facts: unknown = CLEAR, over: Record<string, unknown> = {}) {
  return {
    token: "f1",
    sources: ["u1", "a1"],
    span: ["u1", "a1"],
    prompt: "Condense these rows.",
    summary_target_tokens: 300,
    bound_tokens: 500,
    ...(facts === null ? {} : { span_facts: clone(facts) }),
    ...over,
  }
}

const over = (proposal: any) => ({
  version: 2,
  ok: true,
  verb: "sync",
  state: "over",
  moves: [{ kind: "fold", span: proposal.sources }],
  fold: clone(proposal),
})
const within = () => ({
  version: 2,
  ok: true,
  verb: "sync",
  state: "within",
  tokens: 40,
  moves: [],
  projection: [],
  terminal: { kind: "within" },
})

interface Run {
  ok: boolean
  error?: string
  generateCalls: number
  commitRequests: any[]
  events: any[]
}

async function attempt(world: {
  settings: any
  messages: any[]
  fold: any
  first?: any
}): Promise<Run> {
  const commitRequests: any[] = []
  const events: { channel: string; session: string; detail: any }[] = []
  let generateCalls = 0
  let syncs = 0
  const text = async () => {
    generateCalls++
    return { text: CONDENSED }
  }
  const deps = {
    backend: {
      async call(request: any) {
        if (request.verb === "commit") {
          commitRequests.push(clone(request))
          return clone(FOLD_OK)
        }
        syncs++
        // The first reply is the proposal under test; every later sync says "within", so a
        // turn that committed ends instead of re-proposing on a stub that has no history.
        return syncs === 1 ? clone(world.first ?? over(world.fold)) : clone(within())
      },
    },
    ctx: {
      session: { context: async () => rowsOf(world.messages) },
      generate: { text },
      experimental: { generate: { text } },
    },
    options: {},
    windows: new Map([[KEY, MODEL.limit.context]]),
    settings: world.settings,
    requests: new Map(),
    unresolved: new Map(),
    enabled: true,
    events: {
      append(channel: string, session: string, detail: any) {
        events.push({ channel, session, detail: clone(detail) })
      },
    },
  }
  const event = {
    sessionID: "ses_check",
    model: MODEL,
    messages: clone(world.messages),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  }
  try {
    await handleContext(deps, event)
    return { ok: true, generateCalls, commitRequests, events }
  } catch (error) {
    return { ok: false, error: String((error as any)?.message ?? error), generateCalls, commitRequests, events }
  }
}

/** u1 is long enough to put the turn over budget; a1 is where the citation lives. */
const OVERSIZED = () => [user("u1", "x".repeat(12_000)), assistant("a1", CITES)]

const autoFoldEvents = (run: Run) => run.events.filter((entry) => entry.channel === "auto_fold")

const STORE = store(SETTLED)
process.env.LEDGER_DIR = STORE

// --- AC1: the switch on, a covered span, and not one model call ----------------------

{
  const run = await attempt({ settings: settings(1), messages: OVERSIZED(), fold: fold(CLEAR) })
  // The turn itself ends refused: the stub daemon has no history, so its second sync says
  // "within" while the plugin still measures 4,004 tokens. That is the harness's shape, not
  // the seam's — the observation under test is the commit and the count above it.
  check("A: the turn reaches exactly one commit", run.commitRequests.length === 1, run.error ?? "")
  check("A: no summariser call is made", run.generateCalls === 0, `generateCalls=${run.generateCalls}`)
  check("A: one commit is sent", run.commitRequests.length === 1, `commits=${run.commitRequests.length}`)
  const text = String(run.commitRequests[0]?.summary ?? "")
  check("A: the commit carries the ledger's rendering", text.includes("ledger head="), text.slice(0, 80))
  check("A: the commit names the resolved item", text.includes("item=task-x") && text.includes("ref=task-x#3"))
  check("A: the commit stays inside the stated bound", text.length <= 4 * 500, `chars=${text.length}`)
  const recorded = autoFoldEvents(run)
  check("A: one auto_fold line is recorded", recorded.length === 1, `lines=${recorded.length}`)
  const detail = recorded[0]?.detail ?? {}
  check("A: the decision is resolved", detail.decision === "resolved", String(detail.decision))
  check("A: the saving is stated", detail.saved === 1, String(detail.saved))
  check("A: the commit outcome is recorded", detail.outcome === "committed", String(detail.outcome))
  check("A: the record count is stated", detail.items === 1, String(detail.items))
  check(
    "A: the recorded shape is the documented one",
    JSON.stringify(Object.keys(detail).sort()) ===
      JSON.stringify(
        ["bound", "chars", "decision", "detail", "fold", "head", "items", "ms", "outcome", "reason", "rows", "saved", "sections", "span", "stage", "tokens"].sort(),
      ),
    Object.keys(detail).sort().join(","),
  )
  check("A: no reason and no stage are stated on a resolved fold", detail.reason === null && detail.stage === null)
  check("A: the size is the rendering's, not a model's", detail.chars === text.length, `chars=${detail.chars}`)
  check("A: tokens are the kernel's four-characters-per-token count", detail.tokens === Math.ceil(text.length / 4), String(detail.tokens))
}

// --- AC6: the switch off is today's behaviour, byte for byte -------------------------

{
  const run = await attempt({ settings: settings(0), messages: OVERSIZED(), fold: fold(CLEAR) })
  check("B: the turn reaches exactly one commit", run.commitRequests.length === 1, run.error ?? "")
  check("B: the summariser is called", run.generateCalls === 1, `generateCalls=${run.generateCalls}`)
  check("B: the model's text is committed", run.commitRequests[0]?.summary === CONDENSED)
  check("B: no auto_fold line is recorded", autoFoldEvents(run).length === 0, `lines=${autoFoldEvents(run).length}`)
}

// --- AC3: the two producers send the identical request -------------------------------

{
  const model = await attempt({ settings: settings(0), messages: OVERSIZED(), fold: fold(CLEAR) })
  const ledger = await attempt({ settings: settings(1), messages: OVERSIZED(), fold: fold(CLEAR) })
  const shape = (run: Run) => JSON.stringify(Object.keys(run.commitRequests[0] ?? {}).sort())
  check(
    "C: a model fold and a ledger fold send the same commit request",
    shape(model) === shape(ledger) && shape(ledger) === JSON.stringify(["fold", "session", "summary", "verb"]),
    `${shape(model)} vs ${shape(ledger)}`,
  )
  check(
    "C: both commit the same proposal token",
    model.commitRequests[0]?.fold === ledger.commitRequests[0]?.fold,
    `${model.commitRequests[0]?.fold} vs ${ledger.commitRequests[0]?.fold}`,
  )
  check(
    "C: both commit through the same verb",
    model.commitRequests[0]?.verb === "commit" && ledger.commitRequests[0]?.verb === "commit",
  )
}

// --- AC2: every ineligible span falls back, and the reason is the resolver's ----------

interface Case {
  name: string
  facts?: any
  proposal?: any
  records?: ReadonlyArray<Rec>
  messages?: any[]
  reason: string
  stage: string
}

const cases: Case[] = [
  { name: "an uncovered row", facts: { ...CLEAR, uncovered: { observed: ["row:9"] } }, reason: "uncovered-span", stage: "resolver" },
  { name: "an unobservable uncovered set", facts: { ...CLEAR, uncovered: { unobservable: "the daemon lost the row" } }, reason: "uncovered-work-unobservable", stage: "resolver" },
  { name: "a protected tail", facts: { ...CLEAR, tail: { observed: "protected" } }, reason: "protected-recent-tail", stage: "resolver" },
  { name: "an unobservable tail", facts: { ...CLEAR, tail: { unobservable: "the view was not built" } }, reason: "tail-unobservable", stage: "resolver" },
  { name: "a span below the floor", facts: { ...CLEAR, floor: { observed: "below" } }, reason: "below-break-even-floor", stage: "resolver" },
  { name: "an unobservable floor", facts: { ...CLEAR, floor: { unobservable: "no pressure state" } }, reason: "floor-unobservable", stage: "resolver" },
  { name: "a row the turn does not carry", proposal: fold(CLEAR, { sources: ["u1", "a1", "gone"] }), reason: "linkage-unobservable", stage: "resolver" },
  { name: "a citation to a record the store lacks", messages: [user("u1", "x".repeat(12_000)), assistant("a1", "ref=task-x#7")], reason: "invalidated-record", stage: "resolver" },
  {
    name: "a citation the ledger superseded",
    proposal: fold(CLEAR),
    records: [...SETTLED, { seq: 9, item: "task-x", type: "decision", data: { decision: "clip by cell", supersedes: 3 } }],
    reason: "superseded-record",
    stage: "resolver",
  },
  {
    name: "a citation that names another item's record",
    messages: [user("u1", "x".repeat(12_000)), assistant("a1", "ref=task-z#3")],
    reason: "evidence-malformed",
    stage: "resolver",
  },
  {
    name: "an item still open",
    proposal: fold(CLEAR),
    records: [{ seq: 1, item: "task-x", type: "claim", data: { path: "src/leaf.ts" } }],
    messages: [user("u1", "x".repeat(12_000)), assistant("a1", "ref=task-x#1")],
    reason: "active-work-in-span",
    stage: "resolver",
  },
  {
    name: "an item the ledger never settles",
    records: [{ seq: 2, item: "task-x", type: "note", data: { text: "still thinking" } }],
    messages: [user("u1", "x".repeat(12_000)), assistant("a1", "ref=task-x#2")],
    reason: "unknown-item-status",
    stage: "resolver",
  },
  {
    name: "a record whose epistemic status the ledger cannot name",
    records: [{ seq: 2, item: "task-x", type: "mystery", data: {} }],
    messages: [user("u1", "x".repeat(12_000)), assistant("a1", "ref=task-x#2")],
    reason: "unknown-epistemic-status",
    stage: "resolver",
  },
  { name: "no facts block at all (a daemon that predates the switch)", proposal: fold(null), reason: "no-span-facts", stage: "span-facts" },
  {
    name: "a batched proposal",
    proposal: fold(CLEAR, {
      units: [
        { sources: ["u1"], span: ["u1"], bound_tokens: 300, summary_target_tokens: 200 },
        { sources: ["a1"], span: ["a1"], bound_tokens: 200, summary_target_tokens: 200 },
      ],
    }),
    reason: "batched-fold",
    stage: "span-facts",
  },
]

for (const scenario of cases) {
  const records = scenario.records ?? SETTLED
  process.env.LEDGER_DIR = scenario.records === undefined ? STORE : store(records)
  const run = await attempt({
    settings: settings(1),
    messages: scenario.messages ?? OVERSIZED(),
    fold: scenario.proposal ?? fold(scenario.facts),
  })
  const recorded = autoFoldEvents(run)
  const detail = recorded[0]?.detail ?? {}
  check(`D: ${scenario.name} falls back to the summariser`, run.generateCalls === 1, `generateCalls=${run.generateCalls}`)
  check(`D: ${scenario.name} commits the model's text`, run.commitRequests[0]?.summary === CONDENSED)
  check(`D: ${scenario.name} records ${scenario.reason}`, detail.reason === scenario.reason, String(detail.reason))
  check(`D: ${scenario.name} records the stage`, detail.stage === scenario.stage, String(detail.stage))
  check(`D: ${scenario.name} claims no saving`, detail.saved === 0, String(detail.saved))
  check(`D: ${scenario.name} records no commit outcome`, detail.outcome === null, String(detail.outcome))
  check(`D: ${scenario.name} still says which rows it tried`, detail.rows > 0 && (typeof detail.span === "string" || detail.stage === "span-facts"))
}
process.env.LEDGER_DIR = STORE

// --- the reason vocabulary is closed ------------------------------------------------

{
  const { FALLBACK_REASONS } = (await import("../tools/auto-compress.ts")) as { FALLBACK_REASONS: ReadonlyArray<string> }
  const { HOST_REASONS } = (await import("../plugin/ledger-fold.ts")) as { HOST_REASONS: ReadonlyArray<string> }
  const seen = new Set(cases.map((scenario) => scenario.reason))
  const uncovered = FALLBACK_REASONS.filter((reason) => !seen.has(reason))
  check(
    "E: every one of the resolver's thirteen reasons is exercised here",
    uncovered.length === 0 && FALLBACK_REASONS.length === 13,
    `not exercised: ${uncovered.join(",")}`,
  )
  const recorded = new Set(cases.map((scenario) => scenario.stage))
  check("E: both fallback stages are exercised", recorded.has("resolver") && recorded.has("span-facts"))
  check("E: the host reasons are distinct from the resolver's", HOST_REASONS.every((reason) => !(FALLBACK_REASONS as ReadonlyArray<string>).includes(reason)))
}

console.log(failures === 0 ? `PASS (${passed})` : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
