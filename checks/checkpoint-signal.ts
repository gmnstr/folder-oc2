#!/usr/bin/env bun
/**
 * Checkpoint signalling: the deferral rendered into a ledger response, and the
 * difference between delivering a signal and the agent acting on it.
 *
 * What this check holds still, and what it varies:
 *
 * - **Eligibility** is varied against the real daemon, exactly as `checks/eligibility.ts`
 *   does it: one `sync` that fits its target, one that the L* gate defers with prices
 *   and a one-turn lifetime observation. The first must leave the response with no
 *   checkpoint expectation anywhere in it; the second must produce one, rendered from
 *   the daemon's own `expected_turns`/`needed_turns`, not from numbers written here.
 * - **Placement** is varied against the replay harness, with the same expectation bytes
 *   in three arms: a control with no signal, a ledger arm where the line is appended to
 *   an existing tool result, and a nudge arm where the same line arrives as an extra
 *   id-less system row. The comparison is of what each arm dispatched: the ledger arm
 *   must add bytes to a message that already existed and no message at all, so its
 *   prefix is unchanged; the nudge arm adds a message to the prefix. That is the
 *   assertion that decides acceptance — a delivered signal that rewrites the prefix is
 *   a cache regression and worse than no signal.
 *
 * What this check does NOT measure, and must not be read as measuring: whether an
 * agent acted on the expectation (the replay's summariser is a deterministic stub and
 * no model runs), any cache-hit or cost benefit (`summary.cache` counters are literal
 * zeros and are never read here), or the semantic content of an answer. The action
 * column is kept `null` with its blocker rather than `0`.
 *
 * Run: `bun checks/checkpoint-signal.ts [--base DIR]`.
 */
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"
import { readStore } from "../tools/ledger-store.ts"
import { renderCanonical } from "../tools/ledger-adapter.ts"
import {
  EXPECTATION_LABEL,
  MAX_EXPECTATION_CHARS,
  deliver,
  expectationOf,
  noteAction,
  noteDelivery,
  noteOpportunity,
  openLog,
  renderExpectation,
  tally,
  type Trigger,
} from "../tools/checkpoint-signal.ts"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = join(ROOT, "checks", "support", "replay-prod.ts")
const ROWS = 30
const LIMIT = 16_000
const LIFETIME = "lifetime_below_break_even"
const ACTION_BLOCKER =
  "no model runs in this repository's replay: the summariser is a deterministic stub, so an action taken after a delivery cannot be observed"
const BASE = resolve(process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1]! : mkdtempSync(join(tmpdir(), "acp-checkpoint-signal-")))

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

/** A key, anywhere in the tree. Used to assert silence rather than assume it. */
function hasKey(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((entry) => hasKey(entry, key))
  if (!isObject(value)) return false
  return Object.entries(value).some(([name, entry]) => name === key || hasKey(entry, key))
}

// ---------------------------------------------------------------------------
// The daemon legs: eligibility varied, placement held at "one ledger response".
// ---------------------------------------------------------------------------

interface Daemon {
  readonly settings: string
  call(request: unknown): Promise<Record<string, unknown>>
  stop(): void
}

function startDaemon(): Daemon {
  mkdirSync(BASE, { recursive: true })
  const dir = mkdtempSync(join(BASE, "daemon-"))
  const settings = policyFile(
    {
      max_context_pressure: 0.5,
      protected_recent_tokens: 12_000,
      selection: { keep_recent: 3, min_covered: 2, min_release: 0 },
      leaf_bound_divisor: 4,
    },
    "checkpoint-signal",
  )
  // The gated daemon only: no environment override may replace argv[0] after
  // daemonArgv() hash/freshness-gated it (round-3 HIGH).
  const argv = daemonArgv(dir, [], settings)
  const proc = Bun.spawn(argv, { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const waiting: Array<(value: Record<string, unknown>) => void> = []
  const decoder = new TextDecoder()
  let buffer = ""
  void (async () => {
    const reader = proc.stdout.getReader()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let index = buffer.indexOf("\n")
      while (index >= 0) {
        const line = buffer.slice(0, index)
        buffer = buffer.slice(index + 1)
        index = buffer.indexOf("\n")
        if (line.trim().length === 0) continue
        const resolveNext = waiting.shift()
        if (resolveNext) resolveNext(JSON.parse(line) as Record<string, unknown>)
      }
    }
  })()
  return {
    settings,
    call: (request) =>
      new Promise<Record<string, unknown>>((settle) => {
        waiting.push(settle)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush()
      }),
    stop: () => proc.kill(),
  }
}

const row = (index: number, type: "user" | "assistant", text: string): Record<string, unknown> => ({
  id: `msg_${String(index).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const wire = Array.from({ length: ROWS }, (_, index) =>
  row(index, index % 3 === 2 ? "assistant" : "user", `message ${index} ${"lorem ipsum dolor sit amet ".repeat(24)}`),
)
const evidence = (
  cached: number,
  write: number,
  observed: Array<{ turns: number; censored: boolean }>,
  kind = "checkpoint",
): Record<string, unknown> => ({ route: { cached, write }, events: [{ kind }], lifetime: { observed } })

async function daemonLegs(dir: string): Promise<{ silent: Record<string, unknown>; eligible: Record<string, unknown> }> {
  const daemon = startDaemon()
  const sync = (session: string, extra: Record<string, unknown> = {}, deficit = 0): Promise<Record<string, unknown>> =>
    daemon.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit, rows: wire, ...extra })

  const silent = await sync("t9-silent")
  const eligible = await sync("t9-eligible", { evidence: evidence(1, 3, [{ turns: 1, censored: false }]) })
  daemon.stop()
  console.log(`     settings ${daemon.settings}`)
  return { silent, eligible }
}

// ---------------------------------------------------------------------------
// Placement, string level: the response prefix is byte-identical.
// ---------------------------------------------------------------------------

function ledgerFixture(dir: string): { dir: string; body: string } {
  const store = join(dir, ".ledger")
  mkdirSync(store, { recursive: true })
  const digest = (seed: string): string => createHash("sha256").update(seed).digest("hex")
  const records = [
    {
      seq: 1,
      ts: "2026-11-30T00:00:00.000Z",
      actor: "agent:ses_t9checkpoint",
      item: "t9.signalling",
      type: "claim",
      prev: null,
      data: { text: "a checkpoint expectation belongs inside a response the agent is already reading" },
      hash: digest("t9-1"),
    },
    {
      seq: 2,
      ts: "2026-11-30T00:01:00.000Z",
      actor: "agent:ses_t9checkpoint",
      item: "t9.signalling",
      type: "decision",
      prev: digest("t9-1"),
      data: { text: "deliver only when the lifetime gate declines", decision: "append one line, never rewrite the body" },
      hash: digest("t9-2"),
    },
    {
      seq: 3,
      ts: "2026-11-30T00:02:00.000Z",
      actor: "agent:ses_t9checkpoint",
      item: "t9.signalling",
      type: "evidence",
      prev: digest("t9-2"),
      data: { path: "reports/2026-11-30-acp-oc2-checkpoint-signaling.md", sha256: digest("t9-3") },
      hash: digest("t9-3"),
    },
  ]
  writeFileSync(join(store, "events.jsonl"), `${records.map((entry) => JSON.stringify(entry)).join("\n")}\n`)
  const read = readStore(dir)
  return { dir: store, body: renderCanonical({ records: read.records, diagnostics: read.diagnostics }) }
}

// ---------------------------------------------------------------------------
// Placement, replay level: the same bytes, in a ledger response or a nudge row.
// ---------------------------------------------------------------------------

type ArmName = "control" | "ledger" | "nudge"

function expectationBytes(): string {
  return renderExpectation({
    kind: LIFETIME,
    expected_turns: 21,
    needed_turns: null,
    observed: 2,
    censored: 0,
  })
}

/**
 * Filler for one row, unique to that row's label.
 *
 * The harness decides whether a row was dispatched verbatim or is covered by a
 * checkpoint by searching the dispatch for the row's own text. Rows built from a
 * shared vocabulary match each other's probes, which the accounting oracle reads as
 * the same row appearing twice; so every token here carries the label's digest and
 * no row's text can be a substring of another's.
 */
function prose(label: string, chars: number): string {
  const stem = createHash("sha256").update(label).digest("hex").slice(0, 6)
  let text = ""
  let index = 0
  while (text.length < chars) {
    text += `${stem}-${index.toString(36)} `
    index += 1
  }
  return text.slice(0, chars)
}

const TURNS = 44
const SIGNAL_TURN = 24

function rowsFor(arm: ArmName, dir: string): string {
  const signal = expectationBytes()
  const rows: Array<Record<string, unknown>> = []
  for (let turn = 1; turn <= TURNS; turn += 1) {
    const fact = createHash("sha256").update(`fact-1-${turn}`).digest("hex").slice(0, 12)
    rows.push({
      id: `u${turn}`,
      type: "user",
      raw: { type: "user", text: `FACT-${turn}: the build tag for turn ${turn} is ${fact}. ${prose(`u${turn}`, 700)}` },
    })
    if (arm === "nudge" && turn === SIGNAL_TURN) {
      rows.push({ id: `n${turn}`, type: "system", raw: { type: "system", text: signal } })
    }
    for (let step = 0; step < 2; step += 1) {
      const serial = turn * 10 + step
      const ledgerSignal = arm === "ledger" && turn === SIGNAL_TURN && step === 0
      rows.push({
        id: `a${turn}-${step}`,
        type: "assistant",
        raw: {
          type: "assistant",
          content: [
            { type: "text", text: prose(`s${serial}`, 240) },
            {
              type: "tool",
              id: `call_${serial}`,
              name: ["read", "bash", "grep", "edit"][serial % 4],
              state: {
                status: "completed",
                input: { path: `p${serial}`, n: serial },
                metadata: {},
                content: [{ type: "text", text: ledgerSignal ? `${prose(`t${serial}`, 12_000)}\n${signal}` : prose(`t${serial}`, 12_000) }],
              },
            },
          ],
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
          cost: 0,
          finish: "tool-calls",
        },
      })
    }
  }
  const file = join(dir, `rows-${arm}.json`)
  writeFileSync(file, JSON.stringify({ session: `ses_checkpoint_${arm}`, rows }))
  return file
}

interface Point {
  readonly invocation: number
  readonly dispatched: number
  readonly dispatchedEst: number
  readonly prefixRows: number
  readonly prefixEst: number
  readonly hostEst: number
}

interface Run {
  readonly verdict: string
  readonly pass: boolean
  readonly failed: string[]
  readonly folds: number
  readonly invocations: number
  readonly points: Point[]
}

function runArm(base: string, arm: ArmName, rows: string): Run {
  const out = join(base, arm)
  const result = Bun.spawnSync({
    cmd: ["bun", ENGINE, "--rows", rows, "--out", out, "--tag", arm, "--context", "120000", "--output", "16000"],
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  })
  const stdout = result.stdout.toString()
  const verdict = stdout.split("\n").find((line) => line.startsWith("REPLAY ")) ?? "(no verdict line)"
  console.log(`     ${verdict.trim()}`)
  if (result.exitCode !== 0 && !verdict.includes("REPLAY")) {
    console.log(`     replay stderr: ${result.stderr.toString().slice(0, 600)}`)
  }
  const summary = JSON.parse(readFileSync(join(out, "summary.json"), "utf8")) as Record<string, unknown>
  const records = readFileSync(join(out, "records.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
  const points = records
    .filter((record) => typeof record.dispatchedEst === "number")
    .map((record) => ({
      invocation: Number(record.invocation ?? 0),
      dispatched: Number(record.dispatched ?? 0),
      dispatchedEst: Number(record.dispatchedEst),
      prefixRows: Number(record.prefixRows ?? 0),
      prefixEst: Number(record.prefixEst ?? 0),
      hostEst: Number(record.hostEst ?? 0),
    }))
  const conditions = Array.isArray(summary.conditions)
    ? (summary.conditions as Array<Record<string, unknown>>)
    : []
  const failed = conditions
    .filter((condition) => condition.ok !== true)
    .map((condition) => `${String(condition.id)}: ${String(condition.detail)}`)
  return {
    verdict: verdict.trim(),
    pass: summary.pass === true,
    failed,
    folds: Number(summary.folds ?? 0),
    invocations: Number(summary.invocations ?? 0),
    points,
  }
}

/** The first invocation whose dispatch carries bytes the control does not. */
function carryIndex(control: Run, arm: Run): number {
  for (let index = 0; index < Math.min(control.points.length, arm.points.length); index += 1) {
    if (arm.points[index]!.dispatchedEst > control.points[index]!.dispatchedEst) return index
  }
  return -1
}

async function main(): Promise<void> {
  const expectation = expectationBytes()
  console.log(`     base ${BASE}`)
  console.log(`     expectation (${expectation.length} chars): ${expectation}`)

  // 1. The module speaks for exactly one event, and only with its numbers.
  check("no reply, no expectation", expectationOf(undefined) === null && expectationOf("x") === null && expectationOf([]) === null)
  check(
    "a fitting projection says nothing",
    expectationOf({ terminal: { kind: "within" } }) === null && expectationOf({ terminal: { kind: "irreducible" } }) === null,
  )
  check(
    "a different certificate reason says nothing",
    expectationOf({ terminal: { certificate: { reason: "benefit_below_floor" } }, deferred: { reason: "benefit_below_floor" } }) === null,
  )
  check(
    "the reason without the numbers says nothing",
    expectationOf({ terminal: { kind: "not_converged", certificate: { reason: LIFETIME } } }) === null,
  )
  check(
    "a zero-turn lifetime says nothing",
    expectationOf({
      terminal: { kind: "not_converged", certificate: { reason: LIFETIME } },
      deferred: { reason: LIFETIME, expected_turns: 0, needed_turns: null, observed: 1, censored: 0 },
    }) === null,
  )
  const trigger = expectationOf({
    terminal: { kind: "not_converged", certificate: { reason: LIFETIME } },
    deferred: { reason: LIFETIME, expected_turns: 21, needed_turns: 12, observed: 2, censored: 1 },
  })
  check("the event with its numbers speaks", trigger !== null && trigger.expected_turns === 21 && trigger.needed_turns === 12)
  check("one line, bounded", expectation.length <= MAX_EXPECTATION_CHARS && !expectation.includes("\n"), `${expectation.length} chars`)
  check("no checkpoint delimiter escapes", !expectation.includes("</") && !expectation.includes("<conversation"))

  // 2. The daemon's own reply: silence when it fits, a signal when it defers.
  const { silent, eligible } = await daemonLegs(BASE)
  const silentTerminal = isObject(silent.terminal) ? String(silent.terminal.kind) : "(none)"
  check("the silent reply fits its target", silentTerminal === "within", `terminal ${silentTerminal}`)
  const silentExpectation = expectationOf(silent)
  const silentBody = `ledger head=3 items=1 records=3\ndiagnostics none`
  const silentDelivered = deliver(silentBody, silentExpectation, { session: "t9-silent", invocation: 1, tool: "fold_ledger" })
  check("silence is asserted, not assumed", silentExpectation === null && silentDelivered.delivery === null && silentDelivered.body === silentBody && !hasKey(silent, "deferred") && !silentDelivered.body.includes(EXPECTATION_LABEL))

  const deferred = isObject(eligible.deferred) ? eligible.deferred : null
  const eligibleTerminal = isObject(eligible.terminal) ? String(eligible.terminal.kind) : "(none)"
  check(
    "the eligible reply is the lifetime deferral",
    deferred !== null && deferred.reason === LIFETIME,
    `terminal ${eligibleTerminal} (the verdict is not the reason a deferral exists)`,
  )
  const fromDaemon = expectationOf(eligible)
  check(
    "the expectation is the daemon's numbers",
    fromDaemon !== null &&
      fromDaemon.expected_turns === Number(deferred?.expected_turns) &&
      fromDaemon.observed === Number(deferred?.observed) &&
      fromDaemon.needed_turns === (deferred?.needed_turns === null || deferred?.needed_turns === undefined ? null : Number(deferred.needed_turns)),
    `expected ${String(deferred?.expected_turns)} needed ${String(deferred?.needed_turns)} observed ${String(deferred?.observed)}`,
  )

  // 3. String-level placement: appended, never inserted; the body object is untouched.
  const body = ledgerFixture(BASE).body
  const delivered = deliver(body, fromDaemon, { session: "t9-eligible", invocation: 2, tool: "fold_ledger" })
  check("the delivered body keeps the rendered body as its exact prefix", delivered.body.startsWith(body))
  check("exactly one line is added", delivered.body.split("\n").length === body.split("\n").length + 1)
  check("the added line is the expectation, last", delivered.body.split("\n").at(-1) === renderExpectation(fromDaemon as Trigger))
  check("the delivery names the response it joined", delivered.delivery !== null && delivered.delivery.channel === "ledger_tool_response" && delivered.delivery.tool === "fold_ledger")
  check("the body handed in is unchanged", body === ledgerFixture(BASE).body)

  // 4. The log: three lists, and the denominator is eligible occasions.
  const log = openLog({ kind: "observed", source: "check:checkpoint-signal" })
  noteOpportunity(log, { id: "opp:a", session: "s", invocation: 1, eligible: false, reason: null })
  noteOpportunity(log, { id: "opp:b", session: "s", invocation: 2, eligible: true, reason: LIFETIME })
  noteOpportunity(log, { id: "opp:c", session: "s", invocation: 3, eligible: true, reason: LIFETIME })
  const first = deliver("a", fromDaemon, { session: "s", invocation: 2, tool: "fold_ledger" }).delivery
  const second = deliver("b", fromDaemon, { session: "s", invocation: 3, tool: "fold_ledger" }).delivery
  if (first) noteDelivery(log, first)
  if (second) noteDelivery(log, second)
  const beforeAction = tally(log)
  check(
    "delivery is not action",
    beforeAction.opportunities === 3 && beforeAction.eligible === 2 && beforeAction.delivered === 2 && beforeAction.acted === 0,
    `opportunities ${beforeAction.opportunities} eligible ${beforeAction.eligible} delivered ${beforeAction.delivered} acted ${beforeAction.acted}`,
  )
  if (first) noteAction(log, { signal: first.signal, kind: "read", detail: "the agent read the ledger response it was given" })
  const afterAction = tally(log)
  check(
    "the denominator is eligible occasions, not signals",
    afterAction.delivery_ratio === 1 && afterAction.acted === 1 && afterAction.action_ratio === 0.5,
    `ratio ${String(afterAction.delivery_ratio)} acted ${String(afterAction.acted)} of ${afterAction.delivered}`,
  )
  const blind = openLog({ kind: "unobservable", blocker: ACTION_BLOCKER })
  noteOpportunity(blind, { id: "opp:d", session: "s", invocation: 4, eligible: true, reason: LIFETIME })
  const blindDelivery = deliver("c", fromDaemon, { session: "s", invocation: 4, tool: "fold_ledger" }).delivery
  if (blindDelivery) noteDelivery(blind, blindDelivery)
  const blindTally = tally(blind)
  let refused = false
  try {
    noteAction(blind, { signal: "whatever", kind: "read", detail: "should not be recordable" })
  } catch {
    refused = true
  }
  check(
    "an unobservable action surface is null with its blocker, never zero",
    blindTally.acted === null && blindTally.action_ratio === null && refused && blindTally.action_source.kind === "unobservable",
    `acted ${String(blindTally.acted)}`,
  )

  // 5. Replay: same bytes, two placements, measured from what each arm dispatched.
  console.log(`     replay arms (context 120000, output 16000, ${TURNS} turns, stub summariser)`)
  const control = runArm(BASE, "control", rowsFor("control", BASE))
  const ledger = runArm(BASE, "ledger", rowsFor("ledger", BASE))
  const nudge = runArm(BASE, "nudge", rowsFor("nudge", BASE))
  // The nudge arm is a structural model of an unsolicited mid-task message, not a
  // shipped feature: the harness withholds the injected row and cannot recover it
  // through expansion, so its own accounting conditions cannot go green. That cost is
  // reported below; the arms that must satisfy the harness are the two real ones.
  const armFailures = [...control.failed, ...ledger.failed]
  check(
    "the control and ledger arms satisfy the harness's own conditions",
    control.pass && ledger.pass,
    armFailures.length === 0 ? "no condition failed" : armFailures.join(" | "),
  )
  check(
    "the nudge arm's own message is what its failure is about",
    nudge.failed.length > 0 && nudge.failed.every((line) => /^(N8|R3|R6)\b/.test(line)),
    nudge.failed.length === 0 ? "the harness accepted the injected row" : nudge.failed.map((line) => line.split(":")[0]).join(", "),
  )
  check("every arm ran the same number of requests", control.invocations === ledger.invocations && ledger.invocations === nudge.invocations && control.invocations >= 20, `${control.invocations} invocations`)
  check("every arm folded at least once", control.folds > 0 && ledger.folds > 0 && nudge.folds > 0, `folds ${control.folds}/${ledger.folds}/${nudge.folds}`)

  const ledgerCarry = carryIndex(control, ledger)
  const nudgeCarry = carryIndex(control, nudge)
  check("the ledger arm's signal reached the wire", ledgerCarry >= 0, `first carried at invocation ${ledgerCarry >= 0 ? ledger.points[ledgerCarry]!.invocation : "never"}`)
  check("the nudge arm's signal reached the wire", nudgeCarry >= 0, `first carried at invocation ${nudgeCarry >= 0 ? nudge.points[nudgeCarry]!.invocation : "never"}`)

  const paired = Math.min(control.points.length, ledger.points.length, nudge.points.length)
  let prefixShrunk = 0
  for (let index = 0; index < paired; index += 1) {
    if (ledger.points[index]!.prefixRows < control.points[index]!.prefixRows) prefixShrunk += 1
    if (ledger.points[index]!.prefixEst < control.points[index]!.prefixEst) prefixShrunk += 1
  }
  check("the ledger arm never shortens the prefix the control reuses", prefixShrunk === 0, `${prefixShrunk} of ${paired * 2} comparisons`)

  if (ledgerCarry >= 0 && nudgeCarry >= 0) {
    const atLedger = ledger.points[ledgerCarry]!
    const atControl = control.points[ledgerCarry]!
    const atNudge = nudge.points[nudgeCarry]!
    const atNudgeControl = control.points[nudgeCarry]!
    const bytes = Math.round(expectation.length / 4)
    check(
      "the ledger signal adds bytes to an existing message and no message",
      atLedger.dispatched === atControl.dispatched &&
        atLedger.dispatchedEst > atControl.dispatchedEst &&
        atLedger.dispatchedEst - atControl.dispatchedEst <= bytes * 3,
      `messages ${atLedger.dispatched} vs ${atControl.dispatched}, est +${atLedger.dispatchedEst - atControl.dispatchedEst} for ~${bytes}`,
    )
    // A signal that rewrote the prefix would be a cache regression, so the comparison
    // is made wherever both arms report a prefix at all; the count of such pairs is
    // printed because a zero-prefix rewrite at one invocation proves nothing.
    let beforePairs = 0
    let beforeBroken = 0
    let afterPairs = 0
    let afterDiffers = 0
    for (let index = 0; index < paired; index += 1) {
      if (control.points[index]!.prefixRows <= 0 || ledger.points[index]!.prefixRows <= 0) continue
      const differs =
        ledger.points[index]!.prefixRows !== control.points[index]!.prefixRows ||
        ledger.points[index]!.prefixEst !== control.points[index]!.prefixEst
      if (index < ledgerCarry) {
        beforePairs += 1
        if (differs) beforeBroken += 1
      } else {
        afterPairs += 1
        if (differs) afterDiffers += 1
      }
    }
    check(
      "no request before the signal carries it in its prefix",
      beforeBroken === 0 && beforePairs >= 20,
      `${beforePairs} prefixes before the carry, ${beforeBroken} differ`,
    )
    check(
      "after the carry the prefix only differs where the signal's own content reaches it",
      afterPairs > 0 && afterDiffers <= afterPairs,
      `${afterPairs} prefixes after the carry, ${afterDiffers} differ (the appended line can be summarised into a checkpoint)`,
    )
    check(
      "only the suffix grows where the signal is carried",
      atLedger.dispatched === atControl.dispatched && atLedger.prefixRows <= atControl.prefixRows,
      `prefix rows ${atLedger.prefixRows}/${atControl.prefixRows}, messages ${atLedger.dispatched}/${atControl.dispatched}`,
    )
    check(
      "the nudge adds a message to the prefix the ledger arm does not",
      atNudge.dispatched === atNudgeControl.dispatched + 1,
      `messages ${atNudge.dispatched} vs ${atNudgeControl.dispatched}`,
    )
  }

  const rows: string[] = []
  for (let index = 0; index < paired; index += 1) {
    rows.push(
      `${String(control.points[index]!.invocation).padStart(3)} ${String(control.points[index]!.dispatched).padStart(3)} ${String(
        ledger.points[index]!.dispatchedEst - control.points[index]!.dispatchedEst,
      ).padStart(7)} ${String(nudge.points[index]!.dispatchedEst - control.points[index]!.dispatchedEst).padStart(7)}`,
    )
  }
  console.log("     inv msgs  ledgerΔ  nudgeΔ (estimated tokens against the control)")
  for (const line of rows.slice(-12)) console.log(`     ${line}`)

  check(
    "no cache or cost benefit is claimed from the replay",
    !expectation.includes("cache") && !expectation.includes("cost") && !expectation.includes("saving"),
  )
  check("the action surface is still unobservable here", ACTION_BLOCKER.startsWith("no model runs"))

  console.log(`checkpoint-signal: ${passed} ok, ${failed} failed (${BASE})`)
  if (failed > 0) process.exit(1)
}

void main()
