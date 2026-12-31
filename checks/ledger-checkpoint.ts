#!/usr/bin/env bun
/**
 * The ledger tool's checkpoint surface: a real registered tool carrying the T9
 * expectation, and the difference between delivering it and the agent acting.
 *
 * What this check holds still, and what it varies:
 *
 * - **The statement** is varied at the seam `plugin/index.ts` writes it from: a sync
 *   reply carrying `deferred` installs a trigger, a reply that carries none clears it.
 *   The parse is `expectationOf` from `tools/checkpoint-signal.ts`; nothing here
 *   invents a trigger the daemon would not have stated.
 * - **The surface** is the tool as registered — `registerCheckpoint` against a stub
 *   editor, then the real `execute` against a real store on disk. With a live trigger
 *   the body is the rendering plus exactly one expectation line; with none it is
 *   byte-identical to the rendering. Registration happens once per context.
 * - **The ids** are `deliver`'s: stable per (session, invocation, tool), so a
 *   delivery's opportunity and signal can be joined from the event log.
 * - **The action column** stays `null` with its blocker. The tool sees its own
 *   response, not the host's next tool choice, so a fold chosen after a delivery is
 *   invisible here — and a `0` would read as "the agent never acted", which this
 *   check cannot know.
 *
 * Telemetry is asserted to be telemetry: the response body is byte-identical whether
 * or not an event log is attached, and the delivery line is written once per
 * delivered response with the ids and the deferral that produced it.
 *
 * Run: `bun checks/ledger-checkpoint.ts`.
 */
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { renderCanonical } from "../tools/ledger-adapter.ts"
import { readStore } from "../tools/ledger-store.ts"
import {
  EXPECTATION_LABEL,
  deliver,
  expectationOf,
  noteAction,
  renderExpectation,
  type Trigger,
} from "../tools/checkpoint-signal.ts"
import {
  ACTION_BLOCKER,
  LEDGER_DESCRIPTION,
  LEDGER_TOOL,
  checkpointLog,
  checkpointTally,
  registerCheckpoint,
  rememberTrigger,
  resetCheckpoints,
  triggerOf,
} from "../plugin/checkpoint.ts"
import type { EventLog } from "../plugin/events.ts"

const BASE = mkdtempSync(join(tmpdir(), "acp-ledger-checkpoint-"))

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail.length > 0 ? ` — ${detail}` : ""}`)
  } else {
    failed += 1
    console.log(`FAIL ${name}${detail.length > 0 ? ` — ${detail}` : ""}`)
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

// ---------------------------------------------------------------------------
// Fixtures: a store on disk, a stub editor, and an event log that only records.
// ---------------------------------------------------------------------------

function ledgerFixture(dir: string): { dir: string; body: string } {
  const store = join(dir, "store")
  mkdirSync(store, { recursive: true })
  const digest = (seed: string): string => createHash("sha256").update(seed).digest("hex")
  const records = [
    {
      seq: 1,
      ts: "2026-11-30T00:00:00.000Z",
      actor: "agent:ses_t9ledger",
      item: "t9.ledger-tool",
      type: "claim",
      prev: null,
      data: { text: "the checkpoint expectation belongs on a response the agent is already reading" },
      hash: digest("t9l-1"),
    },
    {
      seq: 2,
      ts: "2026-11-30T00:01:00.000Z",
      actor: "agent:ses_t9ledger",
      item: "t9.ledger-tool",
      type: "decision",
      prev: digest("t9l-1"),
      data: { decision: "render the store, append one line, never rewrite the body" },
      hash: digest("t9l-2"),
    },
    {
      seq: 3,
      ts: "2026-11-30T00:02:00.000Z",
      actor: "agent:ses_t9ledger",
      item: "t9.ledger-tool",
      type: "evidence",
      prev: digest("t9l-2"),
      data: { path: "reports/2026-11-30-acp-oc2-t9-ledger-tool-live-adherence.md", sha256: digest("t9l-3") },
      hash: digest("t9l-3"),
    },
  ]
  writeFileSync(join(store, "events.jsonl"), `${records.map((entry) => JSON.stringify(entry)).join("\n")}\n`)
  const read = readStore(store)
  return { dir: store, body: renderCanonical({ records: read.records, diagnostics: read.diagnostics }) }
}

interface EventLine {
  readonly kind: string
  readonly session: string
  readonly detail: Record<string, unknown>
}

function recordingLog(lines: EventLine[]): EventLog {
  return {
    append: (kind: string, session: string, detail: Record<string, unknown>) => {
      lines.push({ kind, session, detail })
    },
  } as unknown as EventLog
}

interface Spec {
  readonly name: string
  readonly description: string
  readonly input: Record<string, unknown>
  readonly options: Record<string, unknown>
  readonly execute: (input: unknown, context: unknown) => Promise<unknown>
}

function stubContext(): { ctx: Record<string, unknown>; specs: Spec[] } {
  const specs: Spec[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: unknown) => void) => {
        fn({
          list: () => specs.map((spec) => ({ name: spec.name })),
          add: (spec: Spec) => {
            specs.push(spec)
          },
        })
      },
    },
  }
  return { ctx, specs }
}

function bodyOf(result: unknown): string {
  const record = isObject(result) ? result : {}
  const content = Array.isArray(record.content) ? record.content : []
  const first = isObject(content[0]) ? content[0] : {}
  return typeof first.text === "string" ? first.text : ""
}

const TRIGGER: Trigger = { kind: "lifetime_below_break_even", expected_turns: 21, needed_turns: null, observed: 2, censored: 0 }

// ---------------------------------------------------------------------------
// The statement: a deferred reply installs, a reply without one clears.
// ---------------------------------------------------------------------------

function main(): void {
  resetCheckpoints()
  const store = ledgerFixture(join(BASE, "a"))

  const deferredReply = {
    version: 2,
    ok: true,
    verb: "sync",
    terminal: { kind: "within" },
    deferred: { reason: "lifetime_below_break_even", expected_turns: 21, needed_turns: null, observed: 2, censored: 0 },
  }
  const parsed = expectationOf(deferredReply)
  check(
    "a reply carrying a deferral parses to the daemon's numbers",
    parsed !== null && same(parsed, TRIGGER),
    parsed === null ? "null" : JSON.stringify(parsed),
  )
  rememberTrigger("ses_statement", parsed)
  check(
    "the installed trigger is what the next response reads",
    same(triggerOf("ses_statement"), TRIGGER),
    JSON.stringify(triggerOf("ses_statement")),
  )

  const plainReply = { version: 2, ok: true, verb: "sync", terminal: { kind: "within" } }
  const cleared = expectationOf(plainReply)
  rememberTrigger("ses_statement", cleared)
  check("a reply without a deferral clears the statement", cleared === null && triggerOf("ses_statement") === null)
  check(
    "a deferral for another reason is not a checkpoint expectation",
    expectationOf({ deferred: { reason: "something_else", expected_turns: 4, observed: 1, censored: 0 } }) === null,
  )
  check(
    "a deferral without a positive lifetime is refused rather than guessed",
    expectationOf({ deferred: { reason: "lifetime_below_break_even", expected_turns: 0, observed: 1, censored: 0 } }) === null,
  )

  // -------------------------------------------------------------------------
  // Registration: one tool, once per context, with the schema the host needs.
  // -------------------------------------------------------------------------

  const lines: EventLine[] = []
  const stub = stubContext()
  const registered = registerCheckpoint(stub.ctx, { dir: store.dir, events: recordingLog(lines) })
  check("registration reaches the editor without throwing", registered instanceof Promise)

  return void registered.then(() => {
    const spec = stub.specs[0]
    check("exactly one tool is registered", stub.specs.length === 1 && spec !== undefined, `count ${stub.specs.length}`)
    check("the tool is named fold_ledger", spec?.name === LEDGER_TOOL, String(spec?.name))
    check("the description is the registered wording", spec?.description === LEDGER_DESCRIPTION)
    check(
      "the schema is a closed empty object",
      spec?.input.type === "object" && spec?.input.additionalProperties === false && same(spec?.input.required, []),
    )
    check(
      "the tool is allowed but not codemode",
      spec?.options.permission === "allow" && spec?.options.codemode === false,
    )

    return registerCheckpoint(stub.ctx, { dir: store.dir }).then(() => {
      check(
        "a second setup on the same context registers nothing twice",
        stub.specs.length === 1,
        `count ${stub.specs.length}`,
      )
      return execution(store, spec!, lines)
    })
  })
}

// ---------------------------------------------------------------------------
// The surface: delivery once per response, byte-identical silence otherwise.
// ---------------------------------------------------------------------------

async function execution(store: { dir: string; body: string }, spec: Spec, lines: EventLine[]): Promise<void> {
  const context = { sessionID: "ses_surface" }

  const quiet = bodyOf(await spec.execute({}, context))
  check(
    "with no trigger the body is byte-identical to the store rendering",
    quiet === store.body,
    `${quiet.length} vs ${store.body.length} chars`,
  )
  check("with no trigger nothing is logged", lines.length === 0, `lines ${lines.length}`)

  rememberTrigger("ses_surface", TRIGGER)
  const treated = bodyOf(await spec.execute({}, context))
  const line = renderExpectation(TRIGGER)
  check("with a trigger the body is the rendering plus one line", treated.startsWith(store.body))
  check(
    "the expectation appears exactly once",
    treated.split(EXPECTATION_LABEL).length === 2,
    `${treated.split(EXPECTATION_LABEL).length - 1} occurrences`,
  )
  check("the appended line is the rendered expectation", treated === `${store.body}\n${line}`)
  check("the silent body is a strict prefix of the treated one", treated.slice(0, store.body.length) === store.body)

  const log = checkpointLog("ses_surface")
  const delivery = log?.deliveries[0]
  check(
    "the delivery names the channel, tool and appended size",
    delivery !== undefined &&
      delivery.channel === "ledger_tool_response" &&
      delivery.tool === LEDGER_TOOL &&
      delivery.appended_chars === line.length + 1,
    JSON.stringify(delivery),
  )
  check(
    "the delivery is recorded once with its ids and its cause",
    lines.length === 1 &&
      lines[0]!.kind === "checkpoint" &&
      lines[0]!.session === "ses_surface" &&
      lines[0]!.detail.signal === delivery?.signal &&
      lines[0]!.detail.opportunity === delivery?.opportunity &&
      lines[0]!.detail.reason === TRIGGER.kind &&
      lines[0]!.detail.expected_turns === TRIGGER.expected_turns,
    JSON.stringify(lines.map((entry) => entry.detail)),
  )

  rememberTrigger("ses_surface", null)
  const quietAgain = bodyOf(await spec.execute({}, context))
  check("a cleared trigger returns the body to the rendering", quietAgain === store.body)

  // -------------------------------------------------------------------------
  // Ids: stable per (session, invocation, tool).
  // -------------------------------------------------------------------------

  const at = { session: "ses_ids", invocation: 7, tool: LEDGER_TOOL }
  const first = deliver("body", TRIGGER, at)
  const second = deliver("body", TRIGGER, at)
  check(
    "the same call yields the same opportunity and signal",
    first.delivery !== null &&
      second.delivery !== null &&
      first.delivery.opportunity === second.delivery.opportunity &&
      first.delivery.signal === second.delivery.signal,
    `${first.delivery?.opportunity} / ${first.delivery?.signal}`,
  )
  const elsewhere = deliver("body", TRIGGER, { ...at, invocation: 8 })
  const anotherTool = deliver("body", TRIGGER, { ...at, tool: "retrieval_expand" })
  check(
    "a new invocation is a new opportunity",
    elsewhere.delivery?.opportunity !== first.delivery?.opportunity &&
      elsewhere.delivery?.signal !== first.delivery?.signal,
  )
  check(
    "a different tool is a different signal on the same opportunity",
    anotherTool.delivery?.opportunity === first.delivery?.opportunity &&
      anotherTool.delivery?.signal !== first.delivery?.signal,
  )
  check(
    "the ids are readable and not empty",
    first.delivery !== null &&
      first.delivery.signal.startsWith("sig:ses_ids:7:") &&
      first.delivery.opportunity === "opp:ses_ids:7",
    `${first.delivery?.opportunity} ${first.delivery?.signal}`,
  )

  // -------------------------------------------------------------------------
  // Telemetry is telemetry: the body does not depend on the log.
  // -------------------------------------------------------------------------

  const silentLines: EventLine[] = []
  const other = stubContext()
  await registerCheckpoint(other.ctx, { dir: store.dir })
  rememberTrigger("ses_logged", TRIGGER)
  rememberTrigger("ses_unlogged", TRIGGER)
  const logged = bodyOf(await spec.execute({}, { sessionID: "ses_logged" }))
  const unlogged = bodyOf(await other.specs[0]!.execute({}, { sessionID: "ses_unlogged" }))
  check("with and without an event log the body is byte-identical", logged === unlogged)
  check(
    "the unlogged session still records its opportunity and delivery in process",
    checkpointLog("ses_unlogged")?.deliveries.length === 1 && silentLines.length === 0,
  )
  check("the logged session wrote one line", lines.some((entry) => entry.session === "ses_logged"))

  // -------------------------------------------------------------------------
  // The action column: null with its blocker, never zero.
  // -------------------------------------------------------------------------

  const tally = checkpointTally("ses_surface")
  check("a tally exists for a session that was offered a signal", tally !== null)
  check("acted is null, not zero", tally?.acted === null, String(tally?.acted))
  check(
    "the action source names the blocker",
    tally?.action_source.kind === "unobservable" &&
      tally.action_source.blocker === ACTION_BLOCKER,
    JSON.stringify(tally?.action_source),
  )
  let refusal = ""
  const surfaceLog = checkpointLog("ses_surface")
  if (surfaceLog !== null) {
    try {
      noteAction(surfaceLog, { signal: "sig:x", kind: "acknowledged", detail: "an action this log cannot see" })
    } catch (error) {
      refusal = error instanceof Error ? error.message : String(error)
    }
  }
  check(
    "an unobservable log refuses to record an action",
    refusal.includes("this log cannot observe actions"),
    refusal,
  )
  check("the blocker says what the tool cannot see", ACTION_BLOCKER.includes("tool choice"))

  // -------------------------------------------------------------------------
  // A store that cannot be read answers with a sentence.
  // -------------------------------------------------------------------------

  const notADir = join(BASE, "b", "not-a-dir")
  mkdirSync(join(BASE, "b"), { recursive: true })
  writeFileSync(notADir, "this is a file, so events.jsonl cannot live under it\n")
  const brokenStub = stubContext()
  await registerCheckpoint(brokenStub.ctx, { dir: notADir })
  let brokenBody = ""
  let brokenError = ""
  try {
    brokenBody = bodyOf(await brokenStub.specs[0]!.execute({}, { sessionID: "ses_unreadable" }))
  } catch (error) {
    brokenError = error instanceof Error ? error.message : String(error)
  }
  check(
    "a broken store answers instead of throwing",
    brokenError === "" && brokenBody.length > 0,
    brokenError.length > 0 ? brokenError : brokenBody.slice(0, 80),
  )
  check(
    "the broken store says what it could not read",
    brokenBody.startsWith("ledger head=") || brokenBody.startsWith("the ledger store could not be read:"),
    brokenBody.slice(0, 120),
  )

  console.log(`ledger-checkpoint: ${passed} ok, ${failed} failed (${BASE})`)
  if (failed > 0) process.exit(1)
}

main()
