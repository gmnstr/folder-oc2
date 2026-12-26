// Phase 2 slice d — NEW D1 "Fit + answer floor" and NEW D2 "Allow, recorded".
//
// Run: bun checks/fault-d-floor.ts
//
// Tests-only slice: against HEAD f3e9cd22 these assertions are RED where the
// product behavior is still missing. They pin:
//
//   T1  a request whose input fits but whose answer room is under the shipped
//       1,024-token output floor is never dispatched below that floor; when the
//       turn is past its work deadline with a fold offered, it must not refuse
//       before trying the reduction; a refusal names the steps tried and why each
//       was not enough.
//   T2  shortening touches only large tool results, oldest first; user and
//       assistant wording rows stay byte-identical; split call/result pairs stay
//       paired.
//   T3  every shortened result carries a model-visible marker stating what was
//       removed (row, chars, sha256) and how to retrieve the original, and going
//       through that route returns the original bytes. Per-run suite reporting of
//       tokens removed is a separate live/** sub-slice, not a marker requirement.
//   T4  the exhausted floor path refuses rather than sends, and the refusal text
//       enumerates the steps tried/not offered and why each was insufficient
//       (a fold not offered is not reported as tried).
//
// Implementation surface (HEAD f3e9cd22, re-derived):
//   * plugin-side D1 ladder: plugin/index.ts deadline refusal 4333-4351,
//     floor branch 5041-5119, spent-span refusal 5070-5078, no-offer refusal
//     5110-5118; accepted-arm inline fold gate `commits === 0` at 4803.
//   * daemon-side D2 shortening: project/src/main.rs digest_oversized 7972-8040
//     (candidate filter accepts non-tool rows when `*at < recent`, line 8037),
//     digest_row 7244-7327; marker text in project/src/digest.rs build 183-257
//     (states total `chars: N` and elided chars, no tokens-removed count);
//     route expand(row:<seq>) main.rs 5805-6100 (bare seq accepted).
//   * live/** per-run reporting is not covered here; it needs an extraction seam
//     in angle-suite/live/src/runner.ts (owned by frozen-package slice).

import { readFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { calibrationOf, countRequest } from "../plugin/admission.ts"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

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
const HOST_RESULT_MESSAGES: any[] = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "captures", "host-2.5.1-tool-result", "hook-host-2.5.1-tool-result.jsonl"), "utf8").trim(),
).messages
const SHIPPED_FLOOR = Number(CANONICAL.output_floor_tokens)
const KEY = "anthropic/claude-opus-4-6"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
function policy(overrides: Record<string, unknown>): any {
  return parseSettings({ ...clone(CANONICAL), ...overrides })
}

// The same estimator the plugin's admission gate uses, so a fixture built around
// `est` means what it says. Otherwise these tests could assert a floor shortfall
// the gate never sees.
const calibration = calibrationOf({
  kind: "unbounded",
  prior: Number(CANONICAL.estimator_prior_tokens_per_char),
  safetyFactor: Number(CANONICAL.estimator_safety_factor),
  overflowStep: Number(CANONICAL.overflow_step),
  maxOverflows: Number(CANONICAL.max_consecutive_overflows),
})
function estOf(messages: ReadonlyArray<unknown>): number {
  return countRequest(messages, { kind: "unbounded", ratio: calibration.ratio, framingBytes: 0 }).est
}

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
function assistant(id: string, text: string) {
  return { id, role: "assistant", content: [{ type: "text", text }] }
}
function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({
    id: message.id,
    type: message.role === "assistant" ? "assistant" : "user",
    raw: message,
  }))
}

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const ABANDON_OK = { version: 2, ok: true, verb: "abandon", dropped: true }

interface World {
  settings: any
  model: any
  messages: any[]
  syncs?: any[]
  syncFn?: (request: any, index: number) => any
  generateFn?: (args: any) => Promise<any>
  commitFn?: (request: any) => any
  store?: Map<string, any>
  detached?: any
  expandFn?: (request: any) => Promise<any>
}

interface Outcome {
  ok: boolean
  refusal?: any
  error?: string
  event: any
  syncRequests: any[]
  commitRequests: any[]
  abandonRequests: any[]
  events: any[]
  generateCalls: number
}

async function attempt(world: World, sessionID: string): Promise<Outcome> {
  const syncRequests: any[] = []
  const commitRequests: any[] = []
  const abandonRequests: any[] = []
  const events: any[] = []
  let generateCalls = 0
  const deps = {
    events: {
      append(kind: string, session: string, detail: Record<string, unknown>) {
        events.push({ kind, session, detail: clone(detail) })
      },
      status: () => ({ path: "", seq: events.length, failed: 0 }),
    },
    backend: {
      async call(request: any) {
        if (request.verb === "expand" && world.expandFn) return world.expandFn(request)
        if (request.verb === "commit") {
          commitRequests.push(clone(request))
          if (world.commitFn) return world.commitFn(request)
          return clone(FOLD_OK)
        }
        if (request.verb === "abandon") {
          abandonRequests.push(clone(request))
          return clone(ABANDON_OK)
        }
        syncRequests.push(clone(request))
        const index = syncRequests.length - 1
        if (world.syncFn) return world.syncFn(request, index)
        const next = world.syncs?.shift()
        if (next === undefined) throw new Error("the check scripted no further sync reply")
        return clone(next)
      },
    },
    ctx: {
      session: { context: async () => rowsOf(world.messages) },
      generate: {
        text: async (args: any) => {
          generateCalls++
          return world.generateFn ? world.generateFn(args) : { text: "condensed record" }
        },
      },
    },
    options: {},
    windows: new Map([[KEY, world.model.limit.context]]),
    settings: world.settings,
    requests: new Map(),
    unresolved: (world.store ??= new Map()),
    detached: world.detached,
    enabled: true,
  }
  const event = {
    sessionID,
    model: world.model,
    messages: clone(world.messages),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  }
  const before = JSON.stringify(world.messages)
  try {
    await handleContext(deps, event)
    return { ok: true, event, syncRequests, commitRequests, abandonRequests, events, generateCalls }
  } catch (error) {
    const refusal = error as any
    return {
      ok: false,
      refusal,
      error: String(refusal?.message ?? refusal),
      event,
      syncRequests,
      commitRequests,
      abandonRequests,
      events,
      generateCalls,
    }
  } finally {
    if (JSON.stringify(world.messages) !== before) {
      check("(harness) the shim did not mutate the host's array in place", false)
    }
  }
}

// A fixture whose input fits the message budget but whose answer room misses the
// shipped 1,024-token floor by 100 tokens. With the shipped reserve floor 8,192
// and margin 2,048 the admission math reserves more than the answer floor, so
// this shape clears only the reserve/margin figures (kept at the shipped floor
// 1,024) the way checks/hook.ts's F-a2-2 fixture does; the 1,024 floor itself is
// the shipped value and is asserted here rather than replaced by 512.
function floorFixture() {
  const messages = [user("msg_a", "x".repeat(3_000)), assistant("msg_b", "y".repeat(1_000))]
  const est = estOf(messages)
  const contextLimit = est + SHIPPED_FLOOR - 100
  const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: contextLimit, output: 0 } }
  const settings = policy({
    output_floor_tokens: SHIPPED_FLOOR,
    output_reserve_floor: 0,
    admission_margin: 0,
    turn_work_budget_ms: 1_000,
    max_folds_per_turn: 8,
    summariser_timeout_ms: 1_000,
  })
  return { messages, est, contextLimit, model, settings }
}

let now = 1_000_000
const realNow = Date.now
Date.now = () => now
const resetClock = () => {
  now = 1_000_000
}

try {
  // --- T1/F1: past-deadline floor-shortfall must not refuse around an offered fold
  check("T1: the shipped output floor is 1,024 tokens", SHIPPED_FLOOR === 1_024 && CANONICAL.output_floor_tokens === 1_024, String(CANONICAL.output_floor_tokens))
  {
    resetClock()
    const { messages, est, contextLimit, model, settings } = floorFixture()
    check(
      "T1/F1 fixture: input fits the message budget and the answer room misses the 1,024 floor",
      est <= contextLimit && contextLimit - est === SHIPPED_FLOOR - 100,
      `est=${est} context=${contextLimit} room=${contextLimit - est}`,
    )
    const sessionID = "ses_d_deadline_floor"
    const running = new Map<string, any>()
    const entry = {
      token: "bg_fold",
      started: now,
      timeoutMs: 0,
      done: new Promise<void>((resolve) => {
        setTimeout(() => {
          running.delete(sessionID)
          resolve()
        }, 0)
      }),
    }
    running.set(sessionID, entry)
    const detached = {
      running,
      failed: new Map(),
      late: new Map(),
      owed: new Map(),
      known: new Map(),
      sent: new Map(),
      stopped: false,
    }
    const projection = [
      { kind: "summary", block: 1, at: "msg_a", covers: ["msg_a", "msg_b"], text: "Condensed summary." },
    ]
    const world: World = {
      settings,
      model,
      messages,
      detached,
      syncFn: (_request, index) => {
        if (index === 0) {
          now += 5_000 // active sync time crosses the 1,000 ms deadline
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_floor", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        if (index === 1) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_floor2", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          target_tokens: Number(contextLimit * 0.75),
          moves: [],
          projection,
          terminal: { kind: "within" },
        }
      },
    }
    const run = await attempt(world, sessionID)
    check(
      "T1/F1: past-deadline floor-shortfall with a fold offered is not refused before the reduction is tried",
      run.ok,
      run.ok
        ? `${run.syncRequests.length} sync(s), ${run.commitRequests.length} commit(s)`
        : `refused ${run.refusal?.code}: ${String(run.error ?? "").slice(0, 180)}`,
    )
    check(
      "T1/F1: no request is dispatched below the 1,024-token floor",
      run.ok ? Number(run.event.options.maxTokens) >= SHIPPED_FLOOR : JSON.stringify(run.event.messages) === JSON.stringify(messages),
      run.ok ? `maxTokens=${run.event.options.maxTokens}` : "refused without mutating the host array",
    )
    if (!run.ok) {
      const evidence = run.refusal?.evidence ?? {}
      const text = String(run.error ?? "")
      const named =
        /fold/i.test(text) &&
        /(untried|not tried|offered|tried)/i.test(text) &&
        /(insufficient|not enough|could not|cannot|under|short|floor)/i.test(text) &&
        /fold/i.test(JSON.stringify(evidence))
      check(
        "T1/F1: a refusal after an offered fold names the fold as tried/untried and why it was not enough",
        named,
        `message=${text.slice(0, 160)}`,
      )
    } else {
      check("T1/F1: admitted turn used the offered reduction before dispatch", run.commitRequests.length >= 1 || run.syncRequests.length >= 2, `${run.syncRequests.length} sync(s), ${run.commitRequests.length} commit(s)`)
    }
  }

  // --- T1: plain floor fit with a fold offered (shipped 1,024 floor)
  {
    resetClock()
    const { messages, model, settings, contextLimit } = floorFixture()
    const projection = [
      { kind: "summary", block: 1, at: "msg_a", covers: ["msg_a", "msg_b"], text: "Condensed summary." },
    ]
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_floor_plain", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          target_tokens: Number(contextLimit * 0.75),
          moves: [],
          projection,
          terminal: { kind: "within" },
        }
      },
    }
    const run = await attempt(world, "ses_d_floor_plain")
    check("T1: a fold offered under the floor is run, not dropped", run.ok && run.commitRequests.length === 1, run.ok ? `${run.commitRequests.length} commit(s)` : String(run.refusal?.code))
    check(
      "T1: the admitted request carries at least the 1,024-token floor",
      run.ok && Number(run.event.options.maxTokens) >= SHIPPED_FLOOR,
      run.ok ? `maxTokens=${run.event.options.maxTokens}` : "not admitted",
    )
  }

  // --- T1/F3: shipped-1,024 variant of checks/convergence.ts S4a
  // A fold worker call that takes 5 ms against a 1 ms turn budget is worker time,
  // not turn spend; the committed move continues to the fitting projection and the
  // turn is admitted at the shipped 1,024-token floor rather than the 512 override
  // convergence.ts:54 uses.
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 6_000, output: 1_024 } }
    const settings = policy({
      output_reserve_floor: 1_024,
      admission_margin: 512,
      output_floor_tokens: SHIPPED_FLOOR,
      turn_work_budget_ms: 1,
    })
    const world: World = {
      settings,
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            moves: [{ kind: "fold", span: ["u1"] }],
            fold: { token: "f_s4a_1024", sources: ["u1"], span: ["u1"], prompt: "Condense row one." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          target_tokens: 4_000,
          moves: [],
          projection: [
            { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." },
            { kind: "message", id: "a1" },
          ],
          terminal: { kind: "within" },
        }
      },
      generateFn: async () => {
        await sleep(5)
        return { text: "condensed record" }
      },
    }
    const run = await attempt(world, "ses_d_s4a_1024")
    check("T1/F3 shipped-1024 variant: one fold committed and the turn is admitted", run.ok && run.commitRequests.length === 1, run.ok ? `${run.commitRequests.length} commit(s)` : String(run.refusal?.code))
    check(
      "T1/F3 shipped-1024 variant: the admitted answer limit is at the shipped 1,024 floor",
      run.ok && Number(run.event.options.maxTokens) >= SHIPPED_FLOOR,
      run.ok ? `maxTokens=${run.event.options.maxTokens}` : "not admitted",
    )
    check(
      "T1/F3 shipped-1024 variant: the settings under test are the shipped 1,024 floor",
      settings.output_floor_tokens === 1_024,
      String(settings.output_floor_tokens),
    )
  }

  // --- T4a: exhausted floor path refuses (not sends) and enumerates tried steps
  {
    resetClock()
    const { messages, model, settings, contextLimit } = floorFixture()
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "digest", row: "msg_a", why: "necessity" }],
            fold: null,
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: contextLimit,
          moves: [],
          fold: null,
        }
      },
    }
    const run = await attempt(world, "ses_d_exhausted")
    check("T4: shortening options that cannot reach the floor end in refusal, not a send", !run.ok, run.ok ? "admitted" : String(run.refusal?.code))
    check(
      "T4: the refused turn leaves the host's array untouched",
      JSON.stringify(run.event.messages) === JSON.stringify(messages) && !run.events.some((entry) => entry.kind === "admission"),
      `${run.event.messages.length} message(s)`,
    )
    // This fixture offers a digest (shortening) move and no fold at all. The
    // refusal must therefore state separately that no fold was offered and that
    // the offered shortening was tried/rejected with the daemon's own reason; it
    // must not pretend a fold was tried when none was offered.
    const text = String(run.error ?? "")
    const evidence = JSON.stringify(run.refusal?.evidence ?? {})
    const foldNotOffered = /fold/i.test(text) && /not offered/i.test(text)
    const shorteningTried =
      /(digest|shorten)/i.test(text) &&
      /necessity/i.test(text) &&
      /(tried|rejected|did not|could not|not enough|insufficient|still|short)/i.test(text)
    check(
      "T4: the refusal states that no fold was offered",
      foldNotOffered && /fold/i.test(text),
      `message=${text.slice(0, 200)}`,
    )
    check(
      "T4: the refusal states the offered shortening was tried/rejected with its reason and why insufficient",
      shorteningTried && /(floor)/i.test(text),
      `message=${text.slice(0, 240)}`,
    )
    check(
      "T4: the refusal evidence records the shortening step reason the daemon gave",
      /necessity/.test(evidence),
      `evidence=${evidence.slice(0, 160)}`,
    )
  }

  // --- T4b: a spent fold offer must not refuse around an offered shortening move
  {
    resetClock()
    const { messages, model, settings, contextLimit } = floorFixture()
    // The applied digest's model-visible marker: the final admitted request must
    // carry this text and its retrieval route, not merely a generic projection
    // string, so admission alone cannot satisfy the success proof.
    const digestMarker =
      "digest — original retained\nrow: 1\nretrieve: expand(row:1)\nkind: user\nchars: 3000\nsha256: " +
      "a".repeat(64)
    const digestStructural = {
      kind: "digest",
      row: 0,
      seq: 1,
      chars: digestMarker.length,
      accept: "committed",
    }
    const projection = [
      { kind: "summary", block: 1, at: "msg_a", covers: ["msg_a"], text: digestMarker },
      { kind: "message", id: "msg_b" },
    ]
    let sawFoldOffer = false
    let sawShorteningOffer = false
    let sawAppliedDigest = false
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          sawFoldOffer = true
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_spent", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        if (index === 1) {
          sawShorteningOffer = true
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [
              { kind: "digest", row: "msg_a", why: "expedience" },
              { kind: "fold", span: ["msg_a", "msg_b"] },
            ],
            fold: { token: "f_spent", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        // The next sync applies the digest daemon-side: the reply carries the
        // applied digest descriptor and a projection whose marker states what was
        // removed and how to get row 1 back.
        sawAppliedDigest =
          digestStructural.kind === "digest" &&
          digestStructural.accept === "committed" &&
          digestMarker.includes("retrieve: expand(row:1)") &&
          digestMarker.includes("digest — original retained")
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          target_tokens: Number(contextLimit * 0.75),
          moves: [digestStructural],
          structural: digestStructural,
          projection,
          terminal: { kind: "within" },
        }
      },
    }
    const run = await attempt(world, "ses_d_spent_fold")
    const errorText = String(run.error ?? "")
    const refusalText = JSON.stringify(run.refusal?.evidence ?? {})
    const foldWasAttempted = sawFoldOffer && run.commitRequests.length === 1
    const shorteningWasAttempted = sawShorteningOffer && run.syncRequests.length >= 3
    const admittedText = JSON.stringify(run.event.messages)
    const appliedDigestReachedAdmission =
      run.ok &&
      sawAppliedDigest &&
      run.syncRequests.length === 3 &&
      run.commitRequests.length === 1 &&
      admittedText.includes("digest — original retained") &&
      admittedText.includes("expand(row:1)")
    check(
      "T4/F2: a spent fold offer does not refuse while a shortening move is still offered",
      run.ok || run.syncRequests.length >= 3,
      run.ok ? `${run.syncRequests.length} sync(s)` : `refused ${run.refusal?.code} after ${run.syncRequests.length} sync(s): ${errorText.slice(0, 160)}`,
    )
    check(
      "T4/F2: the ladder tried the fold then followed the offered shortening to its applied digest marker, then admitted",
      foldWasAttempted &&
        shorteningWasAttempted &&
        (run.ok
          ? appliedDigestReachedAdmission
          : /(digest|shorten)/i.test(errorText) && /expedience/.test(errorText) && /(tried|spent|offered)/i.test(errorText)),
      `commits=${run.commitRequests.length} syncs=${run.syncRequests.length} applied=${sawAppliedDigest} markerInAdmission=${admittedText.includes("expand(row:1)")} ok=${String(run.ok)}`,
    )
    check(
      "T4/F2: after exhausting the offered shortening, refusal (if any) names both steps and why",
      run.ok ||
        (/fold/i.test(errorText) &&
          /(digest|shorten)/i.test(errorText) &&
          /expedience/.test(errorText) &&
          /(already spent|exhaust|tried|insufficient|not enough|could not|under|short)/i.test(errorText) &&
          /expedience/.test(refusalText)),
      run.ok ? "admitted" : `message=${errorText.slice(0, 220)} evidence=${refusalText.slice(0, 120)}`,
    )
  }

  // --- T4/F2b: after the fold is spent and the shortening is tried, still short
  // -> refusal names both tried steps and why each was insufficient.
  {
    resetClock()
    const { messages, model, settings, contextLimit } = floorFixture()
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_spent2", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        if (index === 1) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [
              { kind: "digest", row: "msg_a", why: "expedience" },
              { kind: "fold", span: ["msg_a", "msg_b"] },
            ],
            fold: { token: "f_spent2", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: contextLimit,
          moves: [],
          fold: null,
        }
      },
    }
    const run = await attempt(world, "ses_d_exhausted_fold")
    const errorText = String(run.error ?? "")
    check(
      "T4/F2b: exhausted fold+shortening ends in refusal, not a send",
      !run.ok && run.refusal?.code === "over_budget" && run.syncRequests.length >= 3 && run.commitRequests.length === 1,
      run.ok ? `admitted after ${run.syncRequests.length} sync(s)` : `${run.refusal?.code} after ${run.syncRequests.length} sync(s)`,
    )
    check(
      "T4/F2b: the refusal names the tried fold, the tried shortening with its reason, and why not enough",
      /fold/i.test(errorText) &&
        /tried/i.test(errorText) &&
        /(digest|shorten)/i.test(errorText) &&
        /expedience/.test(errorText) &&
        /(floor)/i.test(errorText) &&
        /(not enough|insufficient|still|short)/i.test(errorText),
      `message=${errorText.slice(0, 260)}`,
    )
    check(
      "T4/F2b: the refusal leaves the host array untouched",
      JSON.stringify(run.event.messages) === JSON.stringify(messages),
      `${run.event.messages.length} message(s)`,
    )
  }

  // --- T4/F3: a fold offered after max_folds_per_turn is reached is skipped; the
  // refusal names the fold limit as why that step could not run, not merely that a
  // fold was tried and was insufficient.
  {
    resetClock()
    const { messages, model, settings, contextLimit } = floorFixture()
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000, max_folds_per_turn: 1 },
      model,
      messages,
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a", "msg_b"] }],
            fold: { token: "f_limit_first", sources: ["msg_a", "msg_b"], span: ["msg_a", "msg_b"], prompt: "Condense both rows." },
          }
        }
        if (index === 1) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [
              { kind: "digest", row: "msg_a", why: "expedience" },
              { kind: "fold", span: ["msg_b"] },
            ],
            fold: { token: "f_limit_second", sources: ["msg_b"], span: ["msg_b"], prompt: "Condense the second row." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: contextLimit,
          moves: [{ kind: "fold", span: ["msg_b"] }],
          fold: { token: "f_limit_third", sources: ["msg_b"], span: ["msg_b"], prompt: "Condense the second row." },
        }
      },
    }
    const run = await attempt(world, "ses_d_fold_limit")
    const errorText = String(run.error ?? "")
    const refusalText = JSON.stringify(run.refusal?.evidence ?? {})
    check(
      "T4/F3: a fold offered after max_folds_per_turn is reached is not taken; the exhausted turn refuses",
      !run.ok && run.refusal?.code === "over_budget" && run.syncRequests.length === 3 && run.commitRequests.length === 1,
      run.ok ? `admitted after ${run.syncRequests.length} sync(s)` : `${run.refusal?.code} after ${run.syncRequests.length} sync(s) commits=${run.commitRequests.length}`,
    )
    check(
      "T4/F3: the refusal names the fold limit and the count/setting as why the further fold could not run",
      /fold/i.test(errorText) &&
        /max_folds_per_turn/i.test(errorText) &&
        /\b1\b/.test(errorText) &&
        /(limit|reached|cap)/i.test(errorText) &&
        /(skipped|could not run|not run|not taken)/i.test(errorText) &&
        /(digest|shorten)/i.test(errorText) &&
        /expedience/.test(errorText) &&
        /(floor)/i.test(errorText),
      `message=${errorText.slice(0, 320)}`,
    )
    check(
      "T4/F3: the refusal evidence records the fold limit skip separately from folds tried",
      /"fold_limit_skipped":true/.test(refusalText) && /"max_folds_per_turn":1/.test(refusalText),
      `evidence=${refusalText.slice(0, 200)}`,
    )
    check(
      "T4/F3: the refusal leaves the host array untouched",
      JSON.stringify(run.event.messages) === JSON.stringify(messages),
      `${run.event.messages.length} message(s)`,
    )
  }

  // --- T4/F4a: the over-budget repeated-span arm must not refuse while the same
  // offer carries a digest/shortening move — it follows the shortening (applied
  // digest evidence + marker) and admits; this mirrors the floor-arm spent fold
  // handling (refuse only when no shortening is offered).
  {
    resetClock()
    const { model, settings, contextLimit } = floorFixture()
    // Over-budget, not floor-shortfall: the input itself exceeds the window, so the
    // repeated-span arm at the over-budget branch is the one that decides this turn.
    const messages = [user("msg_a", "x".repeat(16_000)), assistant("msg_b", "y".repeat(1_000))]
    const est = estOf(messages)
    const digestMarker =
      "digest — original retained\nrow: 1\nretrieve: expand(row:1)\nkind: user\nchars: 3000\nsha256: " +
      "b".repeat(64)
    const digestStructural = {
      kind: "digest",
      row: 0,
      seq: 1,
      chars: digestMarker.length,
      accept: "committed",
    }
    const projection = [
      { kind: "summary", block: 1, at: "msg_a", covers: ["msg_a"], text: digestMarker },
      { kind: "message", id: "msg_b" },
    ]
    let sawRepeatedSpan = false
    let sawShorteningOffer = false
    let sawAppliedDigest = false
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      generateFn: async () => ({ text: "condensed record" }),
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a"] }],
            fold: { token: "f_repeat", sources: ["msg_a"], span: ["msg_a"], prompt: "Condense msg_a." },
          }
        }
        if (index === 1) {
          sawRepeatedSpan = true
          sawShorteningOffer = true
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [
              { kind: "digest", row: "msg_a", why: "expedience" },
              { kind: "fold", span: ["msg_a"] },
            ],
            // The same span already spent by the committed fold: mayTake is false,
            // and the offer also carries a shortening move this arm must follow.
            fold: { token: "f_repeat", sources: ["msg_a"], span: ["msg_a"], prompt: "Condense msg_a." },
          }
        }
        sawAppliedDigest =
          digestStructural.kind === "digest" &&
          digestStructural.accept === "committed" &&
          digestMarker.includes("retrieve: expand(row:1)")
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          target_tokens: Number(contextLimit * 0.75),
          moves: [digestStructural],
          structural: digestStructural,
          projection,
          terminal: { kind: "within" },
        }
      },
    }
    const run = await attempt(world, "ses_d_repeat_shorten")
    const errorText = String(run.error ?? "")
    const admittedText = JSON.stringify(run.event.messages)
    const appliedDigestReachedAdmission =
      run.ok &&
      sawAppliedDigest &&
      run.syncRequests.length === 3 &&
      run.commitRequests.length === 1 &&
      admittedText.includes("digest — original retained") &&
      admittedText.includes("expand(row:1)")
    check(
      "T4/F4a: a repeated spent-span fold offer with a shortening move does not refuse; it follows the shortening and admits",
      est > contextLimit && sawRepeatedSpan && sawShorteningOffer && appliedDigestReachedAdmission,
      `est=${est} budget=${contextLimit} ok=${String(run.ok)} code=${run.refusal?.code} syncs=${run.syncRequests.length} commits=${run.commitRequests.length} applied=${sawAppliedDigest} markerInAdmission=${admittedText.includes("expand(row:1)")} error=${errorText.slice(0, 180)}`,
    )
  }

  // --- T4/F4b: the complementary arm — repeated span with NO shortening offered
  // refuses, enumerates the tried/spent fold and the absent shortening with why
  // insufficient, keeps its evidence intact, and leaves the host array untouched.
  {
    resetClock()
    const { model, settings, contextLimit } = floorFixture()
    const messages = [user("msg_a", "x".repeat(16_000)), assistant("msg_b", "y".repeat(1_000))]
    const est = estOf(messages)
    const world: World = {
      settings: { ...settings, turn_work_budget_ms: 90_000 },
      model,
      messages,
      generateFn: async () => ({ text: "condensed record" }),
      syncFn: (_request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: contextLimit,
            moves: [{ kind: "fold", span: ["msg_a"] }],
            fold: { token: "f_repeat_only", sources: ["msg_a"], span: ["msg_a"], prompt: "Condense msg_a." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: contextLimit,
          moves: [{ kind: "fold", span: ["msg_a"] }],
          fold: { token: "f_repeat_only", sources: ["msg_a"], span: ["msg_a"], prompt: "Condense msg_a." },
        }
      },
    }
    const run = await attempt(world, "ses_d_repeat_no_shorten")
    const errorText = String(run.error ?? "")
    const refusalText = JSON.stringify(run.refusal?.evidence ?? {})
    check(
      "T4/F4b: repeated span with no shortening offered refuses without re-buying the fold",
      est > contextLimit && !run.ok && run.refusal?.code === "over_budget" && run.syncRequests.length === 2 && run.commitRequests.length === 1,
      `est=${est} budget=${contextLimit} ${run.ok ? `admitted after ${run.syncRequests.length} sync(s)` : `${run.refusal?.code} after ${run.syncRequests.length} sync(s) commits=${run.commitRequests.length}`}`,
    )
    check(
      "T4/F4b: refusal enumerates the spent fold, the absent shortening, and why it is insufficient",
      /fold/i.test(errorText) &&
        /span/i.test(errorText) &&
        /(spent|tried|already)/i.test(errorText) &&
        /(no shortening|shortening.*not offered|no digest|digest.*not offered)/i.test(errorText) &&
        /(deficit|over target|still|remain)/i.test(errorText),
      `message=${errorText.slice(0, 260)}`,
    )
    check(
      "T4/F4b: refusal evidence is intact (span, folds, commits, digests, shortening_offered false, offered)",
      /"span":\["msg_a"\]/.test(refusalText) &&
        /"folds":1/.test(refusalText) &&
        /"commits":1/.test(refusalText) &&
        /"shortening_offered":false/.test(refusalText) &&
        /"offered":\[/.test(refusalText),
      `evidence=${refusalText.slice(0, 220)}`,
    )
    check(
      "T4/F4b: the refusal leaves the host array untouched",
      JSON.stringify(run.event.messages) === JSON.stringify(messages),
      `${run.event.messages.length} message(s)`,
    )
  }

  // ---------------------------------------------------------------------------
  // T2/T3 — daemon-side D2 shortening, marker and retrieval round-trip.
  // ---------------------------------------------------------------------------
  const stateDir = mkdtempSync(join(tmpdir(), "acp-fault-d-"))
  let daemon: ReturnType<typeof startDaemon> | undefined
  try {
    daemon = startDaemon(stateDir)
    const call = daemon.call

    const bigToolRow = (id: string, tag: string, chars = 45_000) => ({
      id,
      type: "assistant",
      raw: {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "bash",
            state: {
              status: "completed",
              input: { command: `cat ${tag}.log` },
              content: [{ type: "text", text: `${tag}-START ${"z".repeat(Math.max(0, chars - 80))} ${tag}-END` }],
            },
          },
        ],
      },
    })
    const smallAssist = (id: string, text: string) => ({
      id,
      type: "assistant",
      raw: { type: "assistant", content: [{ type: "text", text }] },
    })
    const smallToolRow = (id: string, tag: string) => ({
      id,
      type: "assistant",
      raw: {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "bash",
            state: { status: "completed", input: { command: `cat ${tag}.log` }, content: [{ type: "text", text: `${tag}-small` }] },
          },
        ],
      },
    })
    const splitCall = (id: string, callId: string, path: string) => ({
      id,
      type: "assistant",
      raw: { type: "assistant", content: [{ type: "tool-call", id: callId, name: "read", input: { path } }] },
    })
    const splitResult = (id: string, callId: string, text: string) => ({
      id,
      type: "tool",
      raw: { type: "tool", content: [{ type: "tool-result", id: callId, result: { output: text } }] },
    });

    // D2 last resort: a protected parallel exchange. The daemon stores each
    // completed tool part on its assistant row. Lowered results lack row IDs.
    {
      resetClock()
      const session = "ses_d2_parallel_last_resort"
      const bodies = Array.from({ length: 11 }, (_, i) => `RESULT-${i}-"quoted"\n` + String.fromCharCode(65 + i).repeat(45_000))
      const stored = [
        { id: "msg_parallel_user", type: "user", raw: user("msg_parallel_user", "read the files") },
        ...bodies.map((body, i) => ({
          id: `msg_parallel_${i}`, type: "assistant",
          raw: {
            id: `msg_parallel_${i}`, type: "assistant", role: "assistant",
            content: [{ type: "tool", name: "read", callID: `call_parallel_${i}`,
              state: { status: "completed", input: { path: `file-${i}` }, content: [{ type: "text", text: body }] } }],
          },
        })),
      ]
      const seed = await call({ version: 2, verb: "sync", session, target_tokens: 1_000_000, deficit: 0, rows: stored })
      check("D2 parallel: real daemon accepts original rows", seed.ok === true, JSON.stringify(seed.terminal ?? seed.reason ?? ""))
      const messages: any[] = [user("msg_parallel_user", "read the files")]
      bodies.forEach((_, i) => {
        messages.push({ id: `msg_parallel_${i}`, role: "assistant",
          content: [{ type: "tool-call", id: `call_parallel_${i}`, name: "read", input: { path: `file-${i}` } }] })
      })
      bodies.forEach((body, i) => {
        messages.push({ role: "tool", content: [{ type: "tool-result", id: `call_parallel_${i}`,
          result: { output: body, status: "completed" }, extra: i }] })
      })
      const contextLimit = 16_000
      const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: contextLimit, output: 8192 } }
      const settings = policy({ output_floor_tokens: SHIPPED_FLOOR, output_reserve_floor: 8192, admission_margin: 0 })
      const run = await attempt({
        settings, model, messages,
        expandFn: (request) => call({ version: 2, ...request }),
        syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "over",
          tokens: estOf(messages), moves: [], projection: [],
          terminal: { kind: "irreducible", certificate: { reason: "no group of rows is left that a fold could take whole" } } }),
      }, session)
      const admission = run.events.find((event) => event.kind === "admission")
      const uses: any[] = admission?.detail?.shorteningUses ?? []
      check("D2 parallel: terminal refusal admits after last-resort shortening", run.ok, String(run.error ?? "").slice(0, 180))
      check("D2 parallel: all uses logged oldest first with token estimates",
        uses.length === 11 && uses.every((use, i) => Number.isFinite(use.estimatedTokensRemoved) && use.estimatedTokensRemoved > 0 &&
          use.messageIndex === 12 + i), JSON.stringify(uses.map((u) => [u.messageIndex, u.estimatedTokensRemoved])))
      let intact = true
      let recovered = true
      for (let i = 0; i < bodies.length; i++) {
        const assistantPart = run.event.messages[1 + i]?.content?.[0]
        const toolPart = run.event.messages[12 + i]?.content?.[0]
        const shortened = String(toolPart?.result?.output ?? "")
        const marker = /…\[(\d+) characters left out; fold_expand\(\{ handle: "row:(\d+)" \}\) returns the original\]…/.exec(shortened)
        intact &&= run.event.messages[1 + i]?.role === "assistant" && run.event.messages[12 + i]?.role === "tool" &&
          assistantPart?.type === "tool-call" && assistantPart?.id === `call_parallel_${i}` &&
          toolPart?.type === "tool-result" && toolPart?.id === `call_parallel_${i}` &&
          toolPart?.result?.status === "completed" && toolPart?.extra === i && Boolean(marker)
        if (!marker) { recovered = false; continue }
        const expanded = await call({ version: 2, verb: "expand", session, handle: `row:${marker[2]}`, depth: "full", max_tokens: 200_000 })
        const rendered = String(expanded.items?.[0]?.text ?? "")
        recovered &&= expanded.ok === true && rendered.includes(JSON.stringify(bodies[i]!))
      }
      check("D2 parallel: roles, call/result pairing and metadata survive",
        intact && run.event.messages.length === messages.length)
      check("D2 parallel: each marker expands to the original daemon row", recovered)
      for (const available of [true, false]) {
        resetClock()
        const span = ["msg_parallel_user", "msg_parallel_0"]
        const pending: World = {
          settings, model, messages, store: new Map(),
          syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "over",
            tokens: estOf(messages), moves: [{ kind: "fold", span }], projection: [],
            fold: { token: "f_pending", sources: span, span, prompt: "Condense both rows." } }),
          commitFn: () => { throw new Error("lost reply") },
          expandFn: async request => available ? call({ version: 2, ...request }) : { ok: false },
        }
        const result = await attempt(pending, session)
        const detail = result.events.find(event => event.kind === "admission")?.detail
        check("D2 unresolved: retains pending token with expand=" + available,
          pending.store?.get(session)?.fold_token === "f_pending" && result.abandonRequests.length === 0)
        check("D2 unresolved: dispatch requires retrievable originals, expand=" + available,
          available ? result.ok && detail?.fold_token === "f_pending" && detail.shorteningUses?.length === 11 &&
            result.event.messages.slice(12).every((m: any) => m.content[0].result.output.includes('fold_expand({ handle: "row:'))
            : !result.ok && Boolean(result.refusal), String(result.error ?? "").slice(0, 180))
      }
    }

    // D2 host shapes: real OpenCode 2.5.1 results arrive as {type:"text",value}
    // or, truncated, {type:"content",value:[{type:"text",text}, note]}. The
    // fixture is the captured host request body (hook-host-2.5.1-tool-result).
    {
      resetClock()
      const session = "ses_d2_host_result_shapes"
      const messages = clone(HOST_RESULT_MESSAGES)
      const originalText = messages[3].content[0].result.value as string
      const originalParts = messages[4].content[0].result.value as Array<{ type: string; text: string }>
      const originalBody = originalParts[0]!.text
      const originalNote = originalParts[1]!.text
      const stored = messages.map((message) => ({
        id: String(message.id ?? ""),
        type: message.role === "assistant" ? "assistant" : "user",
        raw: message,
      }))
      const seed = await call({ version: 2, verb: "sync", session, target_tokens: 1_000_000, deficit: 0, rows: stored })
      check("D2 host shapes: real daemon accepts captured host rows", seed.ok === true, JSON.stringify(seed.terminal ?? seed.reason ?? ""))
      const contextLimit = 12_000
      const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: contextLimit, output: 8192 } }
      const settings = policy({ output_floor_tokens: SHIPPED_FLOOR, output_reserve_floor: 8192, admission_margin: 0 })
      const run = await attempt({
        settings, model, messages,
        expandFn: (request) => call({ version: 2, ...request }),
        syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "over",
          tokens: estOf(messages), moves: [], projection: [],
          terminal: { kind: "irreducible", certificate: { reason: "no group of rows is left that a fold could take whole" } } }),
      }, session)
      const admission = run.events.find((event) => event.kind === "admission")
      const uses: any[] = admission?.detail?.shorteningUses ?? []
      check("D2 host shapes: terminal refusal admits after last-resort shortening", run.ok, String(run.error ?? "").slice(0, 180))
      check("D2 host shapes: both uses are logged oldest first with token estimates",
        uses.length === 2 && uses.every((use, i) => Number.isFinite(use.estimatedTokensRemoved) &&
          use.estimatedTokensRemoved > 0 && use.messageIndex === 3 + i),
        JSON.stringify(uses.map((u) => [u.messageIndex, u.row, u.estimatedTokensRemoved])))
      const textPart = run.event.messages[3]?.content?.[0]
      const contentPart = run.event.messages[4]?.content?.[0]
      const textValue = String(textPart?.result?.value ?? "")
      const textMarker = /…\[(\d+) characters left out; fold_expand\(\{ handle: "row:(\d+)" \}\) returns the original\]…/.exec(textValue)
      const contentValue = contentPart?.result?.value
      const contentMarker = Array.isArray(contentValue)
        ? /…\[(\d+) characters left out; fold_expand\(\{ handle: "row:(\d+)" \}\) returns the original\]…/.exec(String(contentValue[0]?.text ?? ""))
        : null
      check("D2 host shapes: text result body is shortened with a visible marker",
        textPart?.type === "tool-result" && textPart?.id === "toolu_text_large" &&
          textPart?.result?.type === "text" && Boolean(textMarker) && textValue.length === 1884 &&
          !textValue.includes(originalText),
        `type=${textPart?.result?.type} len=${textValue.length} marker=${Boolean(textMarker)}`)
      check("D2 host shapes: content result shortens the body and keeps the note verbatim",
        contentPart?.type === "tool-result" && contentPart?.id === "toolu_large" &&
          contentPart?.result?.type === "content" && Array.isArray(contentValue) && contentValue.length === 2 &&
          contentValue[0]?.type === "text" && Boolean(contentMarker) &&
          String(contentValue[0]?.text ?? "").length === 1884 &&
          contentValue[1]?.type === "text" && contentValue[1]?.text === originalNote,
        `type=${contentPart?.result?.type} len=${contentValue?.[0]?.text?.length} noteEqual=${contentValue?.[1]?.text === originalNote}`)
      check("D2 host shapes: the host messages and the 236-char note are unmodified",
        messages[3].content[0].result.value === originalText &&
          messages[4].content[0].result.value[0].text === originalBody &&
          messages[4].content[0].result.value[1].text === originalNote &&
          originalNote.length === 236 && originalBody.length === 51_200 && originalText.length === 50_000)
      let recovered = Boolean(textMarker && contentMarker)
      if (textMarker) {
        const expanded = await call({ version: 2, verb: "expand", session, handle: `row:${textMarker[2]}`, depth: "full", max_tokens: 200_000 })
        const rendered = String(expanded.items?.[0]?.text ?? "")
        recovered &&= expanded.ok === true && rendered.includes(originalText)
      }
      if (contentMarker) {
        const expanded = await call({ version: 2, verb: "expand", session, handle: `row:${contentMarker[2]}`, depth: "full", max_tokens: 200_000 })
        const rendered = String(expanded.items?.[0]?.text ?? "")
        recovered &&= expanded.ok === true && rendered.includes(originalBody) && rendered.includes(originalNote)
      }
      check("D2 host shapes: each marker expands through the daemon to the exact original bytes", recovered)
    }

    // T2: mixed rows; only large tool results may be shortened, oldest first.
    const t2Rows = [
      { id: "msg_user_big", type: "user", raw: { type: "user", text: "u".repeat(45_000) } },
      smallAssist("msg_asst_big", "a".repeat(45_000)),
      { id: "msg_user_small_old", type: "user", raw: { type: "user", text: "earlier request" } },
      smallAssist("msg_asst_small", "noted"),
      bigToolRow("msg_tool_old", "TOOLOLD"),
      splitCall("msg_split_call", "call_small", "small.txt"),
      splitResult("msg_split_result", "call_small", "small outcome"),
      bigToolRow("msg_tool_new", "TOOLNEW"),
      smallToolRow("msg_small_tool", "SMALLTOOL"),
      { id: "msg_user_latest", type: "user", raw: { type: "user", text: "latest request" } },
      smallAssist("msg_final", "done"),
    ]
    const t2 = await call({ version: 2, verb: "sync", session: "ses_d2_limits", target_tokens: 1_000, deficit: 0, rows: t2Rows })
    const t2Projection: any[] = Array.isArray(t2.projection) ? t2.projection : []
    const shortenedIds = new Set<string>()
    const shortenedOrder: string[] = []
    for (const entry of t2Projection) {
      if (entry?.kind === "summary" || entry?.kind === "marker") {
        for (const id of entry.covers ?? []) {
          const value = String(id)
          if (!shortenedIds.has(value)) shortenedOrder.push(value)
          shortenedIds.add(value)
        }
      }
    }
    const messageIds = t2Projection.filter((entry) => entry?.kind === "message").map((entry) => String(entry.id))
    check(
      "T2: the mixed fixture is over the window and some large tool result is shortened",
      Array.isArray(t2.projection) && shortenedIds.size > 0 && shortenedIds.has("msg_tool_old"),
      `state=${t2.state} shortened=${[...shortenedIds].join(",") || "none"}`,
    )
    check(
      "T2: a user message is never shortened (byte-identical message entry retained)",
      !shortenedIds.has("msg_user_big") && messageIds.includes("msg_user_big"),
      `shortened=${JSON.stringify([...shortenedIds])} messages=${JSON.stringify(messageIds)}`,
    )
    check(
      "T2: an agent's own text is never shortened (byte-identical message entry retained)",
      !shortenedIds.has("msg_asst_big") && messageIds.includes("msg_asst_big"),
      `shortened=${JSON.stringify([...shortenedIds])} messages=${JSON.stringify(messageIds)}`,
    )
    check(
      "T2: only large tool results are shortened (no user/assistant/small row covered)",
      [...shortenedIds].every((id) => id === "msg_tool_old" || id === "msg_tool_new"),
      `shortened=${JSON.stringify([...shortenedIds])}`,
    )
    const toolShortenedOrder = shortenedOrder.filter((id) => id === "msg_tool_old" || id === "msg_tool_new")
    check(
      "T2: large tool results are shortened oldest first",
      toolShortenedOrder.length === 0 || toolShortenedOrder[0] === "msg_tool_old",
      `order=${JSON.stringify(toolShortenedOrder)}`,
    )
    check(
      "T2: the split call/result pair stays paired in the sent projection",
      messageIds.includes("msg_split_call") && messageIds.includes("msg_split_result") && !shortenedIds.has("msg_split_call") && !shortenedIds.has("msg_split_result"),
      `messages=${JSON.stringify(messageIds.filter((id) => id.startsWith("msg_split")))} shortened=${JSON.stringify([...shortenedIds])}`,
    )
    // The untouched user/agent rows must still expand to their original bytes.
    const userExpanded = await call({ version: 2, verb: "expand", session: "ses_d2_limits", handle: "row:1", depth: "full", max_tokens: 200_000 })
    const userText = String((userExpanded.items ?? [])[0]?.text ?? "")
    check("T2: the shortened user row expands to the original bytes", userText === "u".repeat(45_000), `${userText.length} chars`)

    // T3: marker + retrieval round-trip on a fixture with one large tool result.
    const t3Rows = [
      { id: "msg_t3_user", type: "user", raw: { type: "user", text: "hello" } },
      smallAssist("msg_t3_asst", "noted"),
      bigToolRow("msg_t3_tool", "T3TOOL"),
    ]
    // Control session: no shortening at a huge target; capture the original row rendering.
    const control = await call({ version: 2, verb: "sync", session: "ses_d3_control", target_tokens: 1_000_000, deficit: 0, rows: t3Rows })
    check("T3 control: huge target leaves the large tool row unshortened", Array.isArray(control.projection) && !(control.projection ?? []).some((entry: any) => entry.kind === "summary"), JSON.stringify((control.projection ?? []).map((entry: any) => entry.kind)))
    const t3ControlExpand = await call({ version: 2, verb: "expand", session: "ses_d3_control", handle: "row:3", depth: "full", max_tokens: 200_000 })
    const originalBytes = String((t3ControlExpand.items ?? [])[0]?.text ?? "")
    check("T3 control: the original tool row has renderable bytes", originalBytes.length > 40_000, `${originalBytes.length} chars`)

    const t3 = await call({ version: 2, verb: "sync", session: "ses_d3_marker", target_tokens: 1_000, deficit: 0, rows: t3Rows })
    const t3Summaries: any[] = (t3.projection ?? []).filter((entry: any) => entry?.kind === "summary" || entry?.kind === "marker")
    const t3ToolSummary = t3Summaries.find((entry) => Array.isArray(entry.covers) && entry.covers.includes("msg_t3_tool"))
    const markerText = String(t3ToolSummary?.text ?? "")
    check("T3: the shortened tool result carries a visible marker in the projection", Boolean(t3ToolSummary) && markerText.length > 0, `summaries=${t3Summaries.length}`)
    check(
      'T3: the marker states the retrieval route fold_expand({ handle: "<handle>" })',
      /retrieve:\s*fold_expand\(\{\s*handle:\s*"[^"]+"\s*\}\)/.test(markerText),
      markerText.slice(0, 140),
    )
    const handleMatch = /retrieve:\s*fold_expand\(\{\s*handle:\s*"([^"]+)"\s*\}\)/.exec(markerText)
    check("T3: the marker's retrieval handle can be parsed", Boolean(handleMatch?.[1]), handleMatch?.[0] ?? "missing")
    // "left out" is the digest's wording for a cut (see project/src/digest.rs build).
    const namedChars = /(\d[\d,_]*)\s*characters?\b[^\n]{0,24}(elided|removed|dropped|omitted|left out)|\b(elided|removed|dropped|omitted|left out)\b[^\n]{0,24}(\d[\d,_]*)\s*characters?/i.test(markerText)
    check("T3: the marker states chars removed by the cut", namedChars, markerText.slice(0, 180))
    const namedRow = /\brow:\s*\d+\b/i.test(markerText)
    const namedSha = /\bsha256:\s*[0-9a-f]{16,}\b/i.test(markerText)
    check(
      "T3: the marker states what was removed (row, chars) and its sha256",
      namedRow && namedChars && namedSha,
      markerText.slice(0, 180),
    )
    if (handleMatch?.[1] !== undefined) {
      const route = await call({ version: 2, verb: "expand", session: "ses_d3_marker", handle: handleMatch[1], depth: "full", max_tokens: 200_000 })
      const items: any[] = route.items ?? []
      const got = String(items[0]?.text ?? "")
      check(
        "T3: the marker's retrieval route returns the original bytes byte-for-byte",
        route.ok === true && items.length > 0 && got === originalBytes,
        `ok=${String(route.ok)} items=${items.length} got=${got.length} original=${originalBytes.length}`,
      )
    } else {
      check("T3: the marker's retrieval route returns the original bytes byte-for-byte", false, "no retrieval handle named in marker")
    }
  } catch (error) {
    check("T2/T3: daemon checks ran", false, `daemon unavailable or error: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    Date.now = realNow
    try {
      if (daemon !== undefined) await daemon.stop()
    } catch {
      // keep the failure count from the checks; cleanup must not hide it
    }
  }
} catch (error) {
  check("fault-d-floor: harness completed", false, `unexpected harness error: ${error instanceof Error ? error.message : String(error)}`)
  Date.now = realNow
}

// Minimal daemon pipe client, in the same bound-every-call shape as checks/floor.ts.
function startDaemon(dir: string) {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const CALL_TIMEOUT_MS = 10_000
  let buffer = ""
  const waiting: Array<{ verb: string; settle(reply: any): void; fail(error: Error): void; done: boolean }> = []
  const pump = (async () => {
    const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        for (const waiter of waiting.splice(0, waiting.length)) {
          waiter.fail(new Error("the daemon closed stdout before answering"))
        }
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        const next = waiting.shift()
        if (next) next.settle(JSON.parse(line))
      }
    }
  })()
  return {
    call(request: unknown): Promise<any> {
      const verb = String((request as any)?.verb ?? (request as any)?.op ?? "request")
      return new Promise((resolve, reject) => {
        const waiter = {
          verb,
          done: false,
          settle(reply: any) {
            if (waiter.done) return
            waiter.done = true
            clearTimeout(timer)
            const at = waiting.indexOf(waiter)
            if (at >= 0) waiting.splice(at, 1)
            resolve(reply)
          },
          fail(error: Error) {
            if (waiter.done) return
            waiter.done = true
            clearTimeout(timer)
            const at = waiting.indexOf(waiter)
            if (at >= 0) waiting.splice(at, 1)
            reject(error)
          },
        }
        const timer = setTimeout(() => {
          waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms`))
        }, CALL_TIMEOUT_MS)
        waiting.push(waiter)
        try {
          ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
          ;(proc.stdin as any).flush?.()
        } catch (error) {
          waiter.fail(new Error(`the daemon's stdin refused the request: ${String(error)}`))
        }
      })
    },
    async stop() {
      proc.kill()
      await pump
    },
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
