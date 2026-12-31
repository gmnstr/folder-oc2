/**
 * folder for OpenCode v2 — transport, the convergence loop and the admission gate.
 *
 * This file moves three things and decides two:
 *
 *   1. the session's persisted rows go to the Rust backend (`folder-oc2d`) and the
 *      projection it answers with is materialised onto the outgoing request,
 *   2. when the backend proposes a fold, the model call is made here and the text
 *      handed back,
 *   3. after every move the array that is about to be dispatched is validated and
 *      measured — that is the only place the real request can be judged.
 *
 * Every context decision — when a fold is due, which span it covers, what the summary
 * prompt says, what is durable, how a revert is absorbed — lives in
 * `project/src/main.rs`. The two decisions that stay here are the ones the daemon
 * cannot make: whether the array the host built is structurally one a provider
 * will accept (`plugin/admission.ts`), and whether what is left after every move
 * actually fits the window.
 *
 * Rules that make this safe to leave enabled:
 *
 *   - It never throws on a daemon fault. OpenCode adapts async hook callbacks
 *     through `Effect.promise`, whose failure type is `never`: a rejected promise
 *     becomes a defect that propagates out of `hooks.trigger` and fails the model
 *     request. A backend that cannot be reached, or answers badly, therefore leaves
 *     the request exactly as the host built it — unless that request is over
 *     budget, in which case no amount of silence makes it dispatchable.
 *   - It *does* throw on a decision: a structurally invalid array, or one measured
 *     above its input budget after every move, is a refusal the caller must see.
 *     P-S and P-Z(i) are properties of what leaves this hook, not of what the
 *     daemon said.
 *   - It enforces its own time. The host neither times out nor cancels a hanging
 *     hook (E1.3), so `daemon_request_timeout_ms` and `summariser_timeout_ms` are
 *     the only bounds there are, and `turn_work_budget_ms` is read between moves.
 */
import { Plugin } from "@opencode/plugin"
import { readFileSync, realpathSync, statSync } from "node:fs"
import { isAbsolute, join, resolve } from "node:path"
import {
  applyProjection,
  checkpointEnvelope,
  checkpointGuide,
  checkpointHandle,
  forgetSummaryToolSession,
  hasCheckpointEnvelope,
  registerSummaryLookup,
  summaryToolRegistryFor,
  SUMMARY_TOOL,
} from "./projection"
import { shortenToolResults } from "./group-shortening"
import type { Message, ProjectionEntry } from "./projection"
import { profileFile, readSettings } from "./settings"
import { createHandoff, extendsRows } from "./handoff"
import type { Anchor, Handoff, Ticket } from "./handoff"
import { watchToolCalls } from "./tool-call-watch"
import type { ToolCallWatch } from "./tool-call-watch"
import { createHash, randomUUID } from "node:crypto"
import { chatNotifier, FoldTurn, foldNoticeText, watchNotices } from "./notice"
import type { ChatNotifier } from "./notice"
import { DEFAULT_MAX_RESULTS, registerRetrieval } from "./retrieval"
import { EventLog } from "./events"
import { registerCheckpoint, rememberTrigger, writeSession } from "./checkpoint"
import { expectationOf } from "../tools/checkpoint-signal"
import { FALLBACK_REASONS } from "../tools/auto-compress"
import { readStore } from "../tools/ledger-store"
import { type FoldRow, HOST_REASONS, ledgerFold } from "./ledger-fold"
import type { ModelPolicy, Settings } from "./settings"
import {
  attribution,
  calibrationOf,
  classifyFailure,
  countRequestWithBody,
  codePointLength,
  joinedSizes,
  PROTO_VERIFY,
  decideSize,
  estimateChars,
  inputBudget,
  measuredChars,
  outputLimit,
  Unmeasurable,
  validateStructure,
} from "./admission"
import type { Calibration, Counter, CountOptions, Failure, Structure, Violation } from "./admission"
import { USAGE_MIN_SAMPLES } from "./admission"
import { type UsageWatch, startUsageWatch } from "./usage-watch"

export { applyProjection, checkpointEnvelope } from "./projection"
export type { Message, ProjectionEntry } from "./projection"
export { parseSettings, readSettings } from "./settings"
export type { ModelPolicy, ModelKind, Settings } from "./settings"
export { EventLog } from "./events"
export type { EventKind, EventStatus } from "./events"

const DEFAULT_BACKEND = "folder-oc2d"
const DEFAULT_STATE_DIR = ".folder-oc2"

/** N13/D12: one absolute state directory, resolved once at setup.
 *
 * `.folder-oc2` is a *name*, not a path: the daemon resolves it against its own
 * working directory, so a shim that passed it raw would put the journal, the held
 * prefix and the event log wherever the host happened to be when the child was
 * spawned — two turns of one session could land in two directories. The host
 * supplies its project directory on `ctx.directory` (with `project.directory` as
 * the older spelling); when neither is available the process working directory is
 * the only honest answer left, and it is made absolute here. An operator-supplied
 * `options.stateDir` is absolutised the same way, so every call site downstream —
 * the daemon argv, the event log, the lock message — names the same directory. */
function resolveStateDir(named: string | undefined, ctx: any): string {
  const wanted = typeof named === "string" && named.length > 0 ? named : join(hostDirectory(ctx), DEFAULT_STATE_DIR)
  const absolute = resolve(wanted)
  if (!isAbsolute(absolute)) {
    throw new Error(`the state directory ${JSON.stringify(wanted)} does not resolve to an absolute path`)
  }
  return absolute
}

function hostDirectory(ctx: any): string {
  if (typeof ctx?.directory === "string" && ctx.directory.length > 0) return resolve(ctx.directory)
  if (typeof ctx?.project?.directory === "string" && ctx.project.directory.length > 0) return resolve(ctx.project.directory)
  return process.cwd()
}

/** O1: the one absolute path both sides read.
 *
 * `options.settingsFile` is the operator's own file; otherwise `options.profile` names
 * one of the shipped files (`profileFile`). Both sides read the same file. The path is resolved against the working
 * directory, then through `realpath`, so the daemon is spawned with an absolute
 * path that does not depend on the cwd it happens to inherit. `--settings` is
 * mandatory on the daemon side (N5/O1), so a file that cannot be resolved is a
 * refusal to manage the session, named with the path — never a silent fall back to
 * the daemon's compiled constants, which is a policy nobody chose. */
export function resolveSettingsFile(named: string): string {
  const absolute = resolve(named)
  let real: string
  try {
    real = realpathSync(absolute)
  } catch (error) {
    throw new Error(`the settings file ${absolute} cannot be found: ${detailOf(error)}`)
  }
  try {
    if (!statSync(real).isFile()) throw new Error("it is not a regular file")
  } catch (error) {
    throw new Error(`the settings file ${real} is not usable: ${detailOf(error)}`)
  }
  return real
}

/** A fold whose `commit` was sent and never answered.
 *
 * The token and the span are all the next attempt needs: it must reconcile before
 * it prepares anything, because the journal may already hold that fold. The record
 * lives for the life of the plugin rather than the life of the turn — that is what
 * lets attempt *n+1* inherit what attempt *n* could not confirm. */
export interface Unresolved {
  readonly fold_token: string
  /** The covered row ids, when the reply named them (`fold.sources`). */
  readonly span?: ReadonlyArray<string>
  /** The range descriptor the daemon sent (`fold.span`), kept for evidence only. */
  readonly span_descriptor?: ReadonlyArray<string> | null
  /** How many rows the fold covered, when `fold.sources` was present. */
  readonly count?: number
  /** Commits of the same session that lost their replies after this one. Each is reconciled in turn. */
  readonly later?: ReadonlyArray<Unresolved>
}

/** By session: one plugin process talks to one daemon about many sessions.
 *
 * An obligation, not a cache: a record is written only when a commit's reply is lost, and it is
 * removed only when that session's next sync reconciles it. It is never evicted, so the number of
 * records is the number of commits still unreconciled. */
const UNRESOLVED = new Map<string, Unresolved>()

function lostCommits(deps: ContextDeps): Map<string, Unresolved> {
  return deps.unresolved ?? UNRESOLVED
}

/** Records a commit whose outcome is unknown. One that is already waiting stays first. */
function oweReconciliation(deps: ContextDeps, sessionID: string, owed: Unresolved): void {
  const lost = lostCommits(deps)
  const first = lost.get(sessionID)
  if (first === undefined) lost.set(sessionID, owed)
  else if (![first, ...(first.later ?? [])].some((each) => each.fold_token === owed.fold_token)) {
    lost.set(sessionID, { ...first, later: [...(first.later ?? []), owed] })
  }
}

/** How many times one turn sends a sync while the commit it reconciles keeps changing. */
const SYNC_ATTEMPTS = 3

/** The one way the hook sends a sync. The request carries the session's unresolved commit as it
 * stands when the request is sent. A reply is used only if no other commit of the session is
 * unresolved that the request did not carry: a background commit can lose its reply while this
 * sync is queued or in flight, and the reply then says nothing about that commit. Such a reply,
 * and a transport error with a new token standing, is discarded and the sync goes again with the
 * new token. After `SYNC_ATTEMPTS` sends the turn is refused as an unresolved commit. Returns the
 * reply and the token it carried. */
async function sendSync(
  deps: ContextDeps,
  sessionID: string,
  request: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ reply: SyncReply; carried: Unresolved | undefined }> {
  for (let attempt = 1; ; attempt++) {
    const carried = lostCommits(deps).get(sessionID)
    if (carried === undefined) delete request.fold_token
    else request.fold_token = carried.fold_token
    let reply: SyncReply | undefined
    let failure: unknown
    let failed = false
    try {
      reply = (await deps.backend.call(request, timeoutMs)) as SyncReply
    } catch (error) {
      failed = true
      failure = error
    }
    const now = lostCommits(deps).get(sessionID)
    if (now === undefined || now.fold_token === carried?.fold_token) {
      if (failed) throw failure
      const [next, ...later] = now?.later ?? []
      if (next === undefined || reply?.reconciliation === undefined) return { reply: reply as SyncReply, carried }
      // This commit is settled and another one is not. Each sync settles one, so this ends.
      info(`fold ${now?.fold_token}: reconciled, applied ${JSON.stringify(reply.reconciliation.applied)}; fold ${next.fold_token} is next`)
      lostCommits(deps).set(sessionID, later.length > 0 ? { ...next, later } : next)
      attempt--
      continue
    }
    if (attempt >= SYNC_ATTEMPTS) {
      const refusal = new Refusal(
        "commit_unresolved",
        `fold ${now.fold_token} may or may not have landed, and ${SYNC_ATTEMPTS} syncs in a row were overtaken by ` +
          `a commit that lost its reply; nothing is admitted on them, and the record stays outstanding`,
        { fold_token: now.fold_token, span: now.span ?? null, code: "no_reply" },
      )
      log(refusal.message)
      throw refusal
    }
    log(`fold ${now.fold_token}: its commit lost its reply while a sync was in flight; that sync is sent again with the token`)
  }
}

interface Options {
  /** Path to the `folder-oc2d` binary. */
  backend?: string
  /** Directory for journals, lock files and store ids. */
  stateDir?: string
  /** Model context window, if it cannot be read from the model list. */
  contextLimit?: number
  /** Named settings profile (`plugin/settings.ts` `PROFILES`). Absent means the default
   * profile. Given together with `settingsFile` it is refused: one policy source only. */
  profile?: string
  /** Versioned settings file. Absent means the profile named by `profile`, or the default one;
   * either way it is resolved to an absolute real path and passed to the daemon as
   * `--settings`, which the daemon requires (O1). */
  settingsFile?: string
  /** A file whose text rides the head of every `sync` as one augmentation entry.
   * Check-only, in the style of `ContextDeps.daemonTimeoutMs`: nothing reads it
   * from the environment or from operator settings, so only a caller that already
   * builds this context can name it. Absent leaves the request without an
   * `augmentation` key, which the daemon reads as "unchanged". */
  augmentationFile?: string
  /** Staged handoff for the provider cache (`handoff.ts`). Absent means "off". "off" registers nothing
   * new and sends what it always has. "view" registers the http and generate hooks, and the summary
   * request shows the view the conversation sent, with no hold. "on" does the same and also holds the
   * old view while a commit's new view is primed. Any other value is refused. */
  handoff?: "on" | "off" | "view"
  /** The most a turn waits for a summary before it sends what it can, in milliseconds. Absent means
   * 8000. 0 turns the limit off: the turn waits as long as the summary takes and asks once. */
  waitLimitMs?: number
  /** The answer tokens a request sent at the wait limit should leave room for. Absent means 4096. Tool
   * results are shortened to reach it; when that is not enough, `output_floor_tokens` applies. 0: only the
   * floor applies. */
  waitLimitAnswerTokens?: number
}

/** The handoff's mode: "off" when the option is absent, otherwise the value given. Any other value is
 * refused before the plugin starts anything, naming the three that are allowed. */
export type HandoffMode = "on" | "off" | "view"
export function handoffModeOf(options: Pick<Options, "handoff">): HandoffMode {
  const mode = options.handoff ?? "off"
  if (mode === "on" || mode === "off" || mode === "view") return mode
  throw new Error(`handoff must be "view", "on" or "off", not ${JSON.stringify(mode)}`)
}

/** The wait limit in milliseconds: 8000 when the option is absent, 0 for no limit, otherwise the whole
 * number given. Any other value is refused before the plugin starts anything. */
export function waitLimitOf(options: Pick<Options, "waitLimitMs">): number {
  const limit = options.waitLimitMs ?? 8000
  if (Number.isSafeInteger(limit) && limit >= 0) return limit
  throw new Error(`waitLimitMs must be a whole number of milliseconds, 0 or more, not ${JSON.stringify(limit)}`)
}

/** The answer room a request sent at the wait limit aims for, in tokens: 4096 when the option is absent,
 * 0 for the output floor alone, otherwise the whole number given. Any other value is refused before the
 * plugin starts anything. */
export function waitLimitAnswerTokensOf(options: Pick<Options, "waitLimitAnswerTokens">): number {
  const tokens = options.waitLimitAnswerTokens ?? 4096
  if (Number.isSafeInteger(tokens) && tokens >= 0) return tokens
  throw new Error(`waitLimitAnswerTokens must be a whole number of tokens, 0 or more, not ${JSON.stringify(tokens)}`)
}

/** The daemon's reply to `sync`, v2. Fields the shim does not read are not
 * modelled: an unknown field is the daemon's business, not a reason to fail. */
export interface SyncReply {
  readonly version: 2
  readonly ok: true
  readonly verb: "sync"
  readonly tokens?: number
  readonly target_tokens?: number
  readonly state?: "within" | "over"
  readonly est_tokens?: number
  readonly reconciliation?: { readonly fold_token?: string; readonly applied?: boolean | null }
  readonly moves?: ReadonlyArray<Record<string, unknown>>
  readonly fold?: {
    readonly token: string
    /** The two ids that bound the covered range: `[first, last]`, equal for a
     * one-row leaf. A descriptor, never the set — see `foldCoverage`. */
    readonly span?: ReadonlyArray<string>
    /** The ordered list of every row id the fold covers. This is what a commit
     * covers; `span` only says where the range starts and ends. */
    readonly sources?: ReadonlyArray<string>
    readonly bound_tokens?: number
    /** The number the daemon asks the summariser *to write*, which is always below
     * `bound_tokens` — the bound is what a commit is refused above, and asking for
     * exactly it is what made the live pilot write answers that were thrown away
     * (REVIEW-2026-11-13 F2). A daemon that predates the field omits it. */
    readonly summary_target_tokens?: number
    /** The output limit the daemon allows this summary call. */
    readonly output_allowance_tokens?: number
    /** One entry per section this proposal asks its answer for, in prompt order
     * (`project/src/main.rs:4693-4700`). A batched fold states one entry per
     * section, each carrying the bound and ask of the rows it stands for; a
     * single-summary fold states one entry repeating the whole proposal, and a
     * rollup states none. Only the count is read here, and only to tell the batch
     * the daemon refused from the single-summary fold it falls back to over the
     * same rows — `sources` cannot tell them apart, because a batch's sources are
     * its units' ids in span order and the fallback covers the same rows. */
    readonly units?: ReadonlyArray<{
      readonly sources?: ReadonlyArray<string>
      readonly span?: ReadonlyArray<string>
      readonly bound_tokens?: number
      readonly summary_target_tokens?: number
    }>
    /** The summariser prompt. PROTOCOL-V2.md does not list it; the brief requires
     * the daemon to supply it, and a fold without one cannot be executed. */
    readonly prompt?: string
    /** The same prompt with each covered row named by a pointer, because the conversation above
     * already shows it. Sent only to a request that asked for it (`prompt_in_view`). */
    readonly prompt_in_view?: string
    /** What the daemon's planner knows about this span, stated so the host can decide
     * whether the ledger already holds the replacement (`plugin/ledger-fold.ts`).
     *
     * Present only when `settings.auto_compression` is 1: with the switch off the
     * daemon emits no such key, so a proposal is byte-for-byte what it was before the
     * ledger path existed. `uncovered`, `tail` and `floor` are `Observation`s, the same
     * shape the resolver takes — a state the daemon could not establish arrives
     * `{unobservable: <why>}` and never as a cleared one. `links` is stated too and is
     * the one field the host replaces: which records a row cites is the host's reading
     * of the row's text, not the daemon's, and the daemon does not read the store. */
    readonly span_facts?: {
      readonly span?: unknown
      readonly turns?: unknown
      readonly uncovered?: unknown
      readonly links?: unknown
      readonly tail?: unknown
      readonly floor?: unknown
    }
  } | null
  readonly projection?: ReadonlyArray<ProjectionEntry>
  /** C10: the daemon's prefix over the rows it holds, computed by the daemon over
   * its own stored bytes (R11). The shim echoes it and never computes one. */
  readonly held?: { readonly count?: number; readonly digest?: string }
  /** Only present on the `ok:false` resync reply, which the backend raises as a
   * DaemonError carrying the whole reply. */
  readonly resync?: boolean
  readonly terminal?: {
    readonly kind: "within" | "irreducible" | "not_converged" | "summariser_unavailable"
    readonly certificate?: unknown
    readonly progress?: unknown
    readonly remaining?: unknown
    readonly error?: string
    readonly span?: ReadonlyArray<string>
  }
  /** T9: the daemon's lifetime statement for the projection it just returned. Only
   * `reason` is interpreted here — `lifetime_below_break_even` becomes one
   * checkpoint expectation on the next ledger tool response. A daemon that
   * predates the field omits it, and an omission clears the last statement. */
  readonly deferred?: {
    readonly censored?: number
    readonly expected_turns?: number
    readonly needed_turns?: number | null
    readonly observed?: number
    readonly reason?: string
  }
}

export interface CommitReply {
  readonly version: 2
  readonly ok: true
  readonly verb: "commit"
  readonly applied?: boolean
  /** The daemon's own description of the history the commit wrote
   *  (`project/src/main.rs:777-778`). Typed `unknown` here because it arrives
   *  from outside the shim: the accepting arm uses it only when it is an array,
   *  and treats every other shape as absent. */
  readonly projection?: unknown
}

export type Reply = SyncReply | CommitReply | Record<string, unknown>

/** A refusal this hook makes, as opposed to a fault it absorbs. The code is one
 * of the stable reasons the plan names, so a log line can be matched exactly.
 *
 * OC2 2.2.5 types every session hook as `NoFailures<SessionHooks>` — a rejected
 * promise is a plugin defect, not a supported refusal channel. Throwing this is
 * therefore a deliberate abort: WP1a P4 shows the host turns it into a turn error
 * `{type:"unknown", message:…}` and sends no provider request. The message must
 * stand on its own, because it is all the operator sees. Refuse-vs-pass-through is
 * still open with the operator; until it is decided this is the only channel. */
export class Refusal extends Error {
  constructor(
    readonly code:
      | "fold_malformed"
      | "host_invalid"
      | "projection_invalid_over_budget"
      | "daemon_unavailable_over_budget"
      | "commit_unresolved"
      | "irreducible"
      | "not_converged"
      | "summariser_unavailable"
      | "over_budget",
    message: string,
    readonly evidence?: unknown,
  ) {
    super(message)
    this.name = "Refusal"
  }
}

/** A daemon reply that says `ok:false`. The code is the protocol's stable string. */
export class DaemonError extends Error {
  constructor(
    readonly code: string,
    detail: string,
    /** The whole reply. `resync` is a reconciliation, not a fault, and the pair it
     * carries is the only place the daemon states what it actually holds, so the
     * caller needs the reply and not just the code. */
    readonly reply?: Record<string, unknown>,
  ) {
    super(`${code}: ${detail}`)
    this.name = "DaemonError"
  }
}

/** Whether an error is a daemon refusal, including one thrown by another evaluation of
 * this module.
 *
 * The registry below is shared across evaluations in one realm, so a `Backend` built by
 * one evaluation answers requests for the other — and it throws the `DaemonError` class
 * of the evaluation that built it. `instanceof` is false for that copy, which would turn
 * the daemon's own code (`resync`, `state_dir_locked`, …) into a generic "unavailable"
 * on every turn the shared child served. The name and the code are the class's own, so
 * they are read structurally as well. */
export function isDaemonError(error: unknown): error is DaemonError {
  if (error instanceof DaemonError) return true
  const candidate = error as { name?: unknown; code?: unknown } | null | undefined
  return candidate?.name === "DaemonError" && typeof candidate?.code === "string"
}

/** The pair the daemon publishes about the rows it holds (C10/R11). */
export interface HeldPair {
  readonly count: number
  readonly digest: string
}

/** Read a `held` pair out of a reply or out of a resync error's reply. A malformed
 * pair is treated as absent: sending everything is always correct, and a pair this
 * shim cannot reproduce is worse than no pair at all. */
function heldOf(reply: unknown): HeldPair | undefined {
  const held = (reply as { held?: unknown } | null | undefined)?.held
  if (held === null || typeof held !== "object") return undefined
  const count = (held as { count?: unknown }).count
  const digest = (held as { digest?: unknown }).digest
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return undefined
  if (typeof digest !== "string" || digest.length === 0) return undefined
  return { count, digest }
}

/** The size of a request in the daemon's own basis: code points of the serialized
 * message array over four, the same `chars / 4` the daemon bills with. */
export interface Measurement {
  readonly chars: number
  readonly tokens: number
  readonly messages: number
  /** The overhead the triple does not cover, kept beside it so a stored
   * measurement can be recognised as stale instead of being served again. */
  readonly overhead?: number
  /** The id-less content the daemon carries without the triple covering it. */
  readonly idless?: number
  /** How many rows carry an id and a hash of those ids in order. `chars`, `overhead`
   * and `idless` are sums, so two lists whose id-bearing rows differ but whose totals
   * match are indistinguishable to them; this identity tells those lists apart, and
   * an entry without it is never judged fresh. */
  readonly ids?: string
}

export function measure(messages: ReadonlyArray<unknown>): Measurement {
  let text: string | undefined
  try {
    text = JSON.stringify(messages)
  } catch (error) {
    // One cause, one name: a body the serialiser will not take is refused with the
    // counters' own wording (`plugin/admission.ts:170-179`) instead of escaping as
    // the engine's `TypeError`. Every caller then has one error to recognise.
    throw new Unmeasurable(`the message list cannot be serialised: ${error instanceof Error ? error.message : String(error)}`)
  }
  const chars = codePointLength(text ?? "")
  return { chars, tokens: Math.ceil(chars / 4), messages: messages.length }
}

/** `measure` over an array whose `JSON.stringify` text the caller already holds. */
function measureWithBody(messages: ReadonlyArray<unknown>, body: string | undefined, parts?: ReadonlyArray<string>): Measurement {
  if (body === undefined) return measure(messages)
  const chars = parts !== undefined ? joinedSizes(parts).points : codePointLength(body)
  const result = { chars, tokens: Math.ceil(chars / 4), messages: messages.length }
  if (PROTO_VERIFY && JSON.stringify(measure(messages)) !== JSON.stringify(result)) throw new Error("proto: measure drifted")
  return result
}

function charsOf(value: unknown): number {
  if (value === undefined || value === null) return 0
  return codePointLength(JSON.stringify(value) ?? "")
}

export interface Overhead {
  /** `system` + `tools`: the bytes a request carries outside its message list. */
  readonly chars: number
  readonly system: number
  readonly tools: number
}

/** Size the parts of this turn's request that are not messages.
 *
 * The context hook receives `system` and `tools` for the turn it is handling, so
 * this is same-turn evidence. Only sizes cross the boundary: the prompt text and
 * the tool schemas are counted here and never sent to the daemon or written
 * anywhere. It is an estimate on the hook's own JSON, not the provider's count. */
export function overheadOf(event: any): Overhead {
  const system = charsOf(event?.system)
  const tools = charsOf(event?.tools)
  return { chars: system + tools, system, tools }
}

/** How long a request waits for the host's model catalogue. It is a local list, and every caller has
 * an answer for a host that cannot give one. */
const CATALOGUE_TIMEOUT_MS = 2_000

/** The host's model catalogue. Throws when the host fails or does not answer in time. */
async function modelCatalogue(ctx: any): Promise<any[]> {
  const list: any = await withTimeout(Promise.resolve(ctx.model?.list?.()), CATALOGUE_TIMEOUT_MS, "the model catalogue did not answer")
  return Array.isArray(list) ? list : Array.isArray(list?.data) ? list.data : Array.isArray(list?.models) ? list.models : []
}

/** The variant ids a model offers, as the host lists them, or `null` when the host
 * cannot say.
 *
 * The host publishes variants per model — `{variants:[{id:"low"…},{id:"high"…}]}`
 * in the profile, and `["low","high","max"]` from `ctx.model.list()` — so the shim
 * asks rather than assuming: a model with no `low` variant must keep the variant it
 * was given, and a host that cannot answer must not have one invented for it.
 * Memoised per (provider, model) for the life of the plugin: the list does not
 * change under a running session, and a fold is not the place to re-ask. */
async function variantsOf(
  ctx: any,
  providerID: string,
  id: string,
  cache?: Map<string, ReadonlyArray<string> | null>,
): Promise<ReadonlyArray<string> | null> {
  const cacheKey = `${providerID}/${id}`
  const known = cache?.get(cacheKey)
  if (known !== undefined) return known
  let ids: ReadonlyArray<string> | null = null
  try {
    for (const entry of await modelCatalogue(ctx)) {
      if (String(entry?.providerID ?? "") !== providerID || String(entry?.id ?? "") !== id) continue
      const variants = entry?.variants
      if (!Array.isArray(variants)) break
      ids = variants.map((variant: any) => String(typeof variant === "string" ? variant : variant?.id ?? "")).filter((name: string) => name.length > 0)
      break
    }
  } catch (error) {
    // Not remembered: the next fold asks again.
    log(`variant list unavailable: ${detailOf(error)}`)
    return null
  }
  cache?.set(cacheKey, ids)
  return ids
}

/** The model's own output limit from the host's catalogue, or 0 when the host cannot say.
 *
 * OpenCode 2.5.1 gives its hooks only the model's reference, so `event.model` states no
 * limit. Without this lookup every answer was capped at the reserve floor, and a summary at
 * the daemon's allowance, whatever the model takes. A found limit is remembered for the life
 * of the plugin; a failed lookup is asked again. */
export async function catalogOutputOf(deps: Pick<ContextDeps, "ctx" | "outputs">, model: unknown): Promise<number> {
  const ref = model as { providerID?: unknown; id?: unknown; limit?: { output?: unknown } } | null | undefined
  // No stated, remembered or catalogued output limit is ever trusted above the
  // looked-up cap: the reserve that memory reads is the memory of a bounded
  // value, whatever the host or catalogue claims.
  const stated = Number(ref?.limit?.output ?? 0) || 0
  if (stated > 0) return Math.min(stated, LOOKED_UP_OUTPUT_MAX)
  const providerID = String(ref?.providerID ?? "")
  const id = String(ref?.id ?? "")
  if (id === "") return 0
  const key = `${providerID}/${id}`
  const known = deps.outputs?.get(key)
  if (known !== undefined) return Math.min(known, LOOKED_UP_OUTPUT_MAX)
  try {
    const entry = (await modelCatalogue(deps.ctx)).find((item: any) => String(item?.providerID ?? "") === providerID && String(item?.id ?? "") === id)
    const output = Number(entry?.limit?.output ?? 0) || 0
    const capped = Math.min(output, LOOKED_UP_OUTPUT_MAX)
    if (output > 0) deps.outputs?.set(key, capped)
    return capped
  } catch (error) {
    log(`model limits unavailable: ${detailOf(error)}`)
    return 0
  }
}

/** The most this plugin asks for one answer on a looked-up limit, however much the model takes.
 * It is the number OpenCode itself uses for a model whose limit it does not know. */
const LOOKED_UP_OUTPUT_MAX = 32_000

/** Once the wait limit has passed, a tool result longer than this may be shortened in the outgoing copy.
 * Every other cause keeps `summary_row_chars`. */
const WAIT_LIMIT_ROW_CHARS = 8_000

/** The largest augmentation file read into a sync request. The augmentation rides the head of
 * the request as one entry; a file beyond this is skipped whole rather than truncated mid-text. */
const AUGMENTATION_MAX_BYTES = 64_000

/** The model a fold's summary is written with when its call is stateless. A call through the
 * session is served at the session's own variant: the host takes no model there.
 *
 * The summariser is on the turn's critical path: it runs inside the same request
 * the user is waiting for, and on the deployed profile it inherited the
 * conversation's `#high` variant — 55–120 s per fold, one timeout at 120.119 s,
 * against 7.763 s for an ordinary turn. Reasoning effort is what a summary does not
 * need, so a model that offers `low` writes it at `low` while the conversation keeps
 * the variant the user chose.
 *
 * Three cases keep this from being a silent policy of its own: the model is not at
 * `high` (already cheaper, or unstated — untouched), the host does not list a `low`
 * variant (untouched: inventing one would fail the call and cost the fold), or the
 * host cannot list variants at all (untouched). Only the reference changes; the
 * provider and model id are the conversation's, so nothing here is specific to one
 * provider. */
/** Lowest reasoning effort names in preference order; summaries pick the first
 * one the active model advertises so any model runs at its lowest supported effort. */
const LOWEST_REASONING_EFFORTS = ["none", "minimal", "low"] as const

export function lowestReasoningEffort(variants: ReadonlyArray<string> | null): string | undefined {
  if (variants === null) return undefined
  for (const effort of LOWEST_REASONING_EFFORTS) {
    if (variants.includes(effort)) return effort
  }
  return undefined
}

export function summaryModelOf(model: unknown, variants: ReadonlyArray<string> | null): unknown {
  const ref = model as { providerID?: unknown; id?: unknown; variant?: unknown } | null | undefined
  if (ref === null || typeof ref !== "object") return model
  const target = lowestReasoningEffort(variants)
  if (target === undefined || ref.variant === target) return model
  return { ...(ref as Record<string, unknown>), variant: target }
}

async function summariserModel(deps: ContextDeps, model: unknown): Promise<unknown> {
  const ref = model as { providerID?: unknown; id?: unknown } | null | undefined
  if (ref === null || typeof ref !== "object") return model
  const variants = await variantsOf(deps.ctx as any, String(ref.providerID ?? ""), String(ref.id ?? ""), deps.variants)
  const chosen = summaryModelOf(model, variants)
  return chosen
}

/** OC2 2.2.5 deprecated `ctx.generate` in favour of `ctx.experimental.generate`. */
function generateText(ctx: ContextDeps["ctx"], prompt: string, model: unknown): unknown {
  const experimental = ctx.experimental?.generate?.text
  if (typeof experimental === "function") return experimental.call(ctx.experimental?.generate, { prompt, model })
  return ctx.generate.text({ prompt, model })
}

export interface ContextDeps {
  /** Anything with the `Backend.call` shape — a stub in the checks. */
  backend: { call(request: unknown, timeoutMs: number): Promise<any> }
  ctx: {
    session: { context(args: { sessionID: string }): Promise<unknown> }
    generate: { text(args: { prompt: string; model: unknown }): unknown }
    /** OC2 2.2.5 moved `generate` here; the old path still answers when absent. */
    experimental?: { generate?: { text(args: { prompt: string; model: unknown }): unknown } }
    /** The host's model catalogue, asked for the variants a model offers. Optional:
     * a host that cannot list them keeps the summariser on the conversation's own
     * variant rather than guessing at one. */
    model?: { list(args?: unknown): unknown }
  }
  options: Options
  /** The project directory the host reported for this plugin (`hostDirectory`):
   * where the ledger store and checkpoints live. The process working directory
   * is the host's, not the project's, so store reads must not default to it.
   * Absent in a check that does not drive the host's project. */
  projectDir?: string
  windows: Map<string, number>
  settings: Settings
  /** The variant ids each (provider, model) offers, as the host listed them, with
   * `null` for "the host could not say". Memoised so a fold does not re-ask the
   * catalogue every time it looks for a cheaper variant. */
  variants?: Map<string, ReadonlyArray<string> | null>
  /** The output limit of each (provider, model) the host's catalogue stated. See `catalogOutputOf`. */
  outputs?: Map<string, number>
  /** Per (provider, model) calibration, in memory for the life of the plugin. */
  calibration?: Map<string, Calibration>
  /** Pairs the host's step counts with the requests this plugin sent (`plugin/usage-watch.ts`). Absent in
   * a check that does not drive the host's events. */
  usage?: UsageWatch
  /** Per session: the last request and the array dispatched for it, so a retry of the same
   * body is answered from memory instead of taking a second move (P6). Stored readonly: the
   * array is written into the event and read back, never edited in place, and a mutable
   * slot would invite an edit that the memo's key no longer describes. */
  requests?: Map<string, { readonly key: string; readonly dispatched: ReadonlyArray<Message> }>
  /** Background folds (`detached_folds`), created on first use by `detachedOf`. */
  detached?: DetachedState
  /** The most a turn waits for a summary, in ms (`waitLimitOf`). Absent or 0: no limit, and no second
   * summary call either. */
  waitLimitMs?: number
  /** The answer room a request sent at the limit aims for (`waitLimitAnswerTokensOf`). Absent or 0: only
   * the output floor applies. */
  waitLimitAnswerTokens?: number
  /** The clock the wait limit and the second summary call are timed by. Absent: `Date.now` and `setTimeout`. */
  clock?: WaitClock
  /** How summary calls go through the session (`wireSummaryRoute`). Absent on a host without the
   * generate hook: every summary then goes to the stateless call. */
  summaryRoute?: SummaryRoute
  /** The staged handoff, present only with `handoff: "on"` (`wireHandoff`). */
  handoffState?: HandoffState
  /** C5 (c): folds whose commit reply was lost. A real run uses the module-level
   * store; a check injects its own so scenarios do not share one. */
  unresolved?: Map<string, Unresolved>
  /** `false` when setup could not verify the environment; the hook then manages
   * nothing and leaves every request as the host built it. */
  enabled?: boolean
  /** Override for the daemon request timeout, for checks. */
  daemonTimeoutMs?: number
  /** This shim's own event log. Absent means nothing is recorded. */
  events?: EventLog
  /** The size of the array each session last dispatched, so the daemon can place
   * the wire against the request rather than the rows it kept. Optional: a caller
   * without a map behaves as before, and only dispatched turns are recorded. */
  measured?: Map<string, Measurement>
  /** C10: the daemon's own `held` pair per session, echoed on the next sync so the
   * daemon can skip row transfer. The daemon computes it; this shim only carries it
   * back and drops it when the daemon says the prefix moved (R11). */
  held?: Map<string, HeldPair>
  /** The chat-visible notice surface, when this evaluation has one. The server
   * context has none (no `ui`, no `client`, no publish path in OpenCode 2.2.5), so
   * this is null there and the turn's fold is recorded in the event log instead of
   * being reported as shown to a human. A host that does expose a surface hands it
   * in, and every notice goes through it. */
  notify?: ChatNotifier | null
  /** FCT-5a: per session, the summaries a placed `summary_lookup` pair stands
   * for, by synthetic call id (`SummaryToolPlacement.registry` is one session's
   * inner map). Keyed by sessionID (FCT-8.10): only the current session's map
   * clears at its turn start in `runContext`, and a forgotten session's map is
   * dropped whole by the unconditional `session.deleted` hook
   * (`wireSummaryToolForget`, wired at setup regardless of the handoff mode)
   * and, when handoff is on, by its forget hook beside the other per-session
   * state there; the setup literal always creates it, and the type stays
   * optional because a check's stub deps may omit it. */
  summaryToolRegistry?: Map<string, Map<string, string>>
  /** FCT-5a gate 1: setup registered `summary_lookup` (`registerSummaryLookup`
   * added > 0). Absent or false: every summary keeps the baseline rendering. */
  summaryToolRegistered?: boolean
}

function log(message: string) {
  try {
    console.error(`[folder-oc2] ${message}`)
  } catch {
    // stderr may be closed; nothing to do
  }
}

function info(message: string) {
  try {
    console.info(`[folder-oc2] ${message}`)
  } catch {
    // stdout may be closed; nothing to do
  }
}

/** The clock the wait limit and the second summary call are timed by. A check injects its own. `after`
 * returns a function that cancels the timer. */
export interface WaitClock {
  now(): number
  after(ms: number, run: () => void): () => void
}

const systemClock: WaitClock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms)
    return () => clearTimeout(timer)
  },
}

/** An alarm on the deps' clock. `due` settles once `ms` have passed; `cancel` stops it, and a cancelled
 * alarm never settles. */
function alarmOf(deps: ContextDeps, ms: number): { due: Promise<void>; cancel(): void } {
  let stop: () => void = () => undefined
  const due = new Promise<void>((resolve) => {
    stop = (deps.clock ?? systemClock).after(ms, resolve)
  })
  return { due, cancel: () => stop() }
}

/** Race against a timer that is always cleared, so a settled promise never keeps
 * the process alive and a late answer is not delivered twice. */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} within ${timeoutMs}ms`)), timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(asError(error))
      },
    )
  })
}

/** Every daemon in this file is spawned with piped stdin and stdout. The helper exists
 * so the type below is the type of *that* call: `ReturnType<typeof Bun.spawn>` fills
 * Bun's default arguments and types `stdin` as `FileSink | number`, and the numeric arm
 * is the "inherit"/"ignore" form, which has no `write` and no `flush`. */
function spawnBackend(argv: string[]) {
  return Bun.spawn(argv, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
  })
}

type Child = ReturnType<typeof spawnBackend>
type Sink = NonNullable<Child["stdin"]>

interface Waiter {
  resolve(reply: unknown): void
  reject(error: Error): void
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

function detailOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** How long a failed write waits for the child's exit to give the reason. */
const WRITE_EXIT_MS = 1_000
/** How long a child that was sent SIGTERM has to leave before it is killed outright. */
const KILL_GRACE_MS = 2_000

/** How long a child that was sent SIGKILL has to be reaped before it is called
 * unretirable. SIGKILL cannot be caught, but it can still fail to reap — a child in
 * uninterruptible sleep lives on — and an unbounded wait there is the wedge itself. */
const KILL_REAP_MS = 2_000

/** How long the escalation record waits before it is written, to see whether the child it
 * is about was there at all. `gone()` can answer "alive" for a child that has exited and
 * not yet been collected — a zombie still answers `kill(pid, 0)` — and a record written
 * for a child that left by itself is a false escalation in a log scan's history. This is
 * the time a death takes to be noticed, not a second grace. */
const ESCALATION_SETTLE_MS = 20

/** One NDJSON child, one request in flight.
 *
 * The protocol carries no request id, so a reply belongs to the request that is
 * waiting when it arrives. That makes every transport fault fatal: a request that
 * timed out leaves its waiter behind, and the daemon's late answer would be read as
 * the next request's. Instead the child is dropped and the next `call` spawns a
 * fresh one — a lost session in the daemon costs a cold start, an off-by-one reply
 * costs a corrupted context.
 *
 * Every request is stamped `version: 2` here, once, so no caller can forget it; a
 * reply that does not carry `version: 2` means the daemon is not the one this shim
 * speaks to, and the child is dropped for the rest of the plugin's life. */
/** I1: per backend (one daemon lifetime) and session, the row texts the daemon kept. */
interface RowsBase {
  readonly token: string
  readonly texts: ReadonlyArray<string>
}
/** #44: the row texts are kept for the life of a backend, so the store is bounded. A
 * session past either cap loses its base and the next sync sends every row, which the
 * daemon answers exactly as it answers a first sync: an eviction costs bytes, never a
 * wrong projection. The session cap is the daemon's own `SESSION_CAP`: a session it has
 * dropped gets no base from here either. The character budget bounds memory when a few
 * sessions carry very long histories. */
const ROWS_BASE_SESSIONS = 32
const ROWS_BASE_CHARS = 8_000_000

/** Least recently used first. Insertion order is recency: a read or a write moves the
 * session to the end, and the front is evicted while either cap is exceeded. */
class RowsBases {
  private readonly sessions = new Map<string, { base: RowsBase; chars: number }>()
  private chars = 0

  constructor(
    private readonly maxSessions: number,
    private readonly maxChars: number,
  ) {}

  get(sessionID: string): RowsBase | undefined {
    const kept = this.sessions.get(sessionID)
    if (kept === undefined) return undefined
    this.sessions.delete(sessionID)
    this.sessions.set(sessionID, kept)
    return kept.base
  }

  set(sessionID: string, base: RowsBase): void {
    this.delete(sessionID)
    const chars = base.texts.reduce((sum, text) => sum + text.length, 0)
    // A history larger than the whole budget is not kept at all: keeping it would
    // evict every other session for one that cannot stay anyway.
    if (chars > this.maxChars) return
    this.sessions.set(sessionID, { base, chars })
    this.chars += chars
    while (this.sessions.size > this.maxSessions || this.chars > this.maxChars) {
      const oldest = this.sessions.keys().next().value as string
      this.delete(oldest)
    }
  }

  delete(sessionID: string): void {
    const kept = this.sessions.get(sessionID)
    if (kept === undefined) return
    this.chars -= kept.chars
    this.sessions.delete(sessionID)
  }
}

const rowsBases = new WeakMap<object, RowsBases>()

function basesOf(backend: object): RowsBases {
  let sessions = rowsBases.get(backend)
  if (sessions === undefined) {
    sessions = new RowsBases(ROWS_BASE_SESSIONS, ROWS_BASE_CHARS)
    rowsBases.set(backend, sessions)
  }
  return sessions
}

/** The longest prefix of `texts` the daemon is known to hold, with the token naming it. */
function baseFor(backend: object, sessionID: string, texts: ReadonlyArray<string>): { token: string; count: number } | undefined {
  const kept = basesOf(backend).get(sessionID)
  if (kept === undefined) return undefined
  const limit = Math.min(kept.texts.length, texts.length)
  let count = 0
  while (count < limit && kept.texts[count] === texts[count]) count++
  return count > 0 ? { token: kept.token, count } : undefined
}

function rememberBase(backend: object, sessionID: string, stated: unknown, texts: ReadonlyArray<string> | undefined): void {
  const token = (stated as { token?: unknown } | null | undefined)?.token
  const count = (stated as { count?: unknown } | null | undefined)?.count
  if (typeof token !== "string" || texts === undefined || count !== texts.length) {
    basesOf(backend).delete(sessionID)
    return
  }
  basesOf(backend).set(sessionID, { token, texts })
}

function forgetBase(backend: object, sessionID: string): void {
  basesOf(backend).delete(sessionID)
}

/** Perf prototype: a request may carry its `rows` already serialised. */
export const PREBUILT_ROWS = Symbol("folder-oc2.rows-text")

/** #45: the queue bounds. One backend serves every session of a state directory, and a
 * session has one sync waiting at a time, so the request bound is the daemon's session
 * cap: a burst of parallel subagents waits its turn, and only a queue that has stopped
 * draining is refused. A sync-class request may hold at most `QUEUE_SYNC_REQUESTS`
 * places and `QUEUE_SYNC_BYTES` of rows; `commit` and `abandon` may use the whole of
 * `QUEUE_ALL_REQUESTS` and `QUEUE_ALL_BYTES`, so syncs can never starve a settlement. */
export const QUEUE_SYNC_REQUESTS = ROWS_BASE_SESSIONS
export const QUEUE_SYNC_BYTES = 32_000_000
const QUEUE_ALL_REQUESTS = QUEUE_SYNC_REQUESTS + 8
const QUEUE_ALL_BYTES = QUEUE_SYNC_BYTES + 8_000_000

/** #45: a request refused because the backend's queue is full. It is not a
 * `DaemonError` on purpose: the turn takes the path an unavailable daemon takes, which
 * is the one the caller already handles. */
export class QueueFull extends Error {
  readonly code = "queue_full"

  constructor(message: string) {
    super(message)
    this.name = "QueueFull"
  }
}

/** The rows bytes a request carries, read without serialising anything. Only a
 * prebuilt rows text has a size known before the send; any other request counts as
 * zero bytes and is bounded by the request count alone. */
function prebuiltBytes(request: unknown): number {
  if (request === null || typeof request !== "object") return 0
  const text = (request as Record<symbol, unknown>)[PREBUILT_ROWS]
  return typeof text === "string" ? text.length : 0
}

/** `JSON.stringify({ version: 2, ...request })` when the rows text is attached and
 * `rows` is a plain own property; `undefined` sends the caller to the original path. */
function prebuiltLine(request: unknown): string | undefined {
  if (request === null || typeof request !== "object") return undefined
  const rowsText = (request as Record<symbol, unknown>)[PREBUILT_ROWS]
  if (typeof rowsText !== "string") return undefined
  const parts: string[] = []
  for (const [key, value] of Object.entries({ version: 2, ...(request as Record<string, unknown>) })) {
    if (key === "rows") {
      parts.push(`"rows":${rowsText}`)
      continue
    }
    const text = JSON.stringify(value)
    if (text === undefined) continue
    parts.push(`${JSON.stringify(key)}:${text}`)
  }
  return `{${parts.join(",")}}`
}

export class Backend {
  private process: Child | null = null
  /** The retirement of a dropped child: it may still be alive, and while it is it may
   * still hold the state-directory lock. `ensure` waits on this before spawning. */
  private retiring: Promise<void> | null = null
  /** The child `retiring` belongs to. A retirement that fails its reap bound describes a
   * wait that ended, not a child that is gone; the exit is what releases the lock. */
  private retiringChild: Child | null = null
  /** Set the instant `stop` is entered. A turn that was queued when the shim was
   * disposed runs its `ensure` after the retirement `stop` awaited has finished, and
   * without this flag it would spawn a successor: the shim is gone, so nothing is left
   * to retire that child, and it keeps the state-directory `flock` against the next
   * session's daemon. Once set, no successor is spawned and the turn fails by name. */
  private disposed = false
  private queue: Promise<unknown> = Promise.resolve()
  /** #45: admitted requests not yet settled, and the rows bytes they carry. */
  private pending = 0
  private pendingBytes = 0
  private buffer = ""
  private waiters: Waiter[] = []
  /** A predecessor's retirement, awaited once before the first spawn. The exit is the
   * instant the state-directory `flock` is released, so a successor that starts in the
   * gap between one backend's `stop` and its child's exit would meet the same lock the
   * old child still holds. */
  private handover: Promise<void> | null = null

  constructor(
    private readonly bin: string,
    private readonly stateDir: string,
    private readonly settingsFile: string,
  ) {}

  /** Serialized: the backend is a single writer per session, and a fold proposal
   * must not be prepared against state another request has already moved.
   *
   * The round trip is timed around this request alone, after the queue wait: what a
   * slow turn costs in the daemon has to be tellable from what it costs in the
   * provider, and a duration measured from before the queue would carry the previous
   * request's time. The verb is the protocol's own word — a shape, never a payload.
   *
   * #45: the queue is bounded. A request over the bound is refused here, before
   * anything is serialised, with `QueueFull`. `commit` and `abandon` settle a paid
   * summary, so they may use the whole bound; every other request stops at the smaller
   * sync bound and leaves the rest of it free for them. A request is counted from
   * admission until its own send has settled, whatever the outcome, so the counters
   * return to zero once the queue drains. */
  call(request: unknown, timeoutMs: number): Promise<Reply> {
    const verb =
      typeof request === "object" && request !== null && typeof (request as Record<string, unknown>).verb === "string"
        ? String((request as Record<string, unknown>).verb)
        : "request"
    const bytes = prebuiltBytes(request)
    const settles = verb === "commit" || verb === "abandon"
    const maxRequests = settles ? QUEUE_ALL_REQUESTS : QUEUE_SYNC_REQUESTS
    const maxBytes = settles ? QUEUE_ALL_BYTES : QUEUE_SYNC_BYTES
    // A single request larger than the byte bound is admitted into an empty queue: it
    // would otherwise never run at all. It is only ever refused behind other work.
    if (this.pending >= maxRequests || (this.pending > 0 && this.pendingBytes + bytes > maxBytes)) {
      return Promise.reject(
        new QueueFull(
          `the backend already holds ${this.pending} request(s) and ${this.pendingBytes} bytes; ` +
            `the ${verb} is refused before it is sent`,
        ),
      )
    }
    this.pending += 1
    this.pendingBytes += bytes
    const run = this.queue.then(async () => {
      const started = Date.now()
      try {
        return await this.send(request, timeoutMs)
      } finally {
        // Both outcomes, because a failed call still spent the turn's time.
        info(`backend ${verb}: ${Date.now() - started} ms`)
        this.pending -= 1
        this.pendingBytes -= bytes
      }
    })
    this.queue = run.catch(() => undefined)
    return run
  }

  /** The requests the backend holds, admitted and not yet settled, and their bytes. */
  get queued(): { requests: number; bytes: number } {
    return { requests: this.pending, bytes: this.pendingBytes }
  }

  /** Be told about a predecessor's retirement on the same state directory, and wait for
   * it once before the first spawn. The exit is the instant the `flock` is released, so
   * a successor that starts in the gap between one backend's `stop` and its child's
   * exit would meet the lock the predecessor still holds. */
  awaitHandover(ready: Promise<void>): void {
    const prior = this.handover
    this.handover = prior === null ? ready : Promise.all([prior, ready]).then(() => undefined)
  }

  /** Stop the child. Waiters are failed rather than left to hang on a reply that
   * cannot arrive, and the exit is awaited: the shim can be disposed while its child
   * is wedged, and a child that outlives the shim keeps the state-directory `flock`
   * against the next session's daemon. The wait is `retire`'s, so it is bounded.
   *
   * The disposal is recorded first, before anything is awaited: a turn already in the
   * queue reaches `ensure` after this returns, and `ensure` is where a successor would
   * be spawned. A turn that was running when this was called is failed by the `fail`
   * below; it may finish, but it may not start a child. */
  async stop(): Promise<void> {
    this.disposed = true
    this.fail(this.process, new Error("the backend was stopped"))
    const retiring = this.retiring
    if (retiring !== null) {
      // Reported rather than thrown: a disposal hook must not fail the host, and this
      // file does not throw on a daemon fault. The named reason is the point.
      try {
        await retiring
      } catch (error) {
        log(`the backend could not be retired on shutdown: ${detailOf(error)}`)
        return
      }
      this.retiring = null
      this.retiringChild = null
    }
  }

  /** The named refusal a turn gets once the shim is disposed. Checked in `ensure` and
   * nowhere else: that is the only place a child is started, so it is the only place
   * the rule can be broken. */
  private refuseIfStopped(): void {
    if (this.disposed) throw new Error("the backend is stopped; no successor is spawned")
  }

  private async send(request: unknown, timeoutMs: number): Promise<Reply> {
    await this.ensure()
    const process = this.process
    const stdin = process?.stdin
    if (!process || !stdin) throw new Error("the backend did not start")
    const line = prebuiltLine(request) ?? JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })
    if (PROTO_VERIFY && line !== JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })) throw new Error("proto: request line drifted")
    const parsed = (await this.exchange(process, stdin, line, timeoutMs)) as {
      version?: unknown
      ok?: unknown
      error?: { code?: unknown; detail?: unknown }
    }
    if (parsed === null || typeof parsed !== "object") {
      const error = new Error("the backend answered with something that is not an object")
      this.fail(process, error)
      throw error
    }
    if (parsed.version !== 2) {
      // The daemon this shim speaks to is v2 or it is not the daemon. A v1 reply
      // would be silently misread, so the pipe is closed and the child killed.
      const error = new Error(
        `the backend answered with version ${JSON.stringify(parsed.version)}, not 2; ` +
          `this shim speaks protocol v2 only, so the backend is unusable for this session`,
      )
      this.fail(process, error)
      throw error
    }
    if (parsed.ok === false) {
      const code = typeof parsed.error?.code === "string" ? parsed.error.code : "bad_request"
      const detail = typeof parsed.error?.detail === "string" ? parsed.error.detail : "no detail"
      throw new DaemonError(code, detail, parsed as Record<string, unknown>)
    }
    if (parsed.ok !== true) {
      const error = new Error("the backend answered without an `ok` field")
      this.fail(process, error)
      throw error
    }
    return parsed as Reply
  }

  private exchange(process: Child, stdin: Sink, line: string, timeoutMs: number): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      let settled = false
      // A timeout is fatal to the transport, never just to this request: the child
      // will still write its answer, and a later request would read it.
      const timer = setTimeout(
        () => this.fail(process, new Error(`the backend did not answer within ${timeoutMs}ms`)),
        timeoutMs,
      )
      this.waiters.push({
        resolve: (reply) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(reply)
        },
        reject: (error) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          reject(error)
        },
      })
      try {
        stdin.write(`${line}\n`)
        const flushed = stdin.flush()
        if (flushed instanceof Promise) void flushed.catch((error) => this.writeFailed(process, asError(error)))
      } catch (error) {
        this.writeFailed(process, asError(error))
      }
    })
  }

  /** A write that fails usually means the child has left, and its exit says why: a lock
   * that is held, or a crash. The exit gets a short time to report first. The write's own
   * error stands only when the child stays. */
  private writeFailed(process: Child, error: Error): void {
    void this.exitWithin(process, WRITE_EXIT_MS).then(() => this.fail(process, error))
  }

  /** Drop the child, clear every queue and fail every waiter. `process` names the
   * child the fault belongs to; a stale report for an already-replaced child is
   * ignored so it cannot tear down its successor.
   *
   * The turn is failed here and now, but the child is only *retired*: see `retire` for
   * why the exit is awaited rather than assumed. */
  private fail(process: Child | null, error: Error) {
    if (process !== null && this.process !== process) return
    const current = this.process
    this.process = null
    this.buffer = ""
    const waiters = this.waiters
    this.waiters = []
    if (current) {
      const retiring = this.retire(current)
      // The failure is reported to whoever awaits the retirement — the next `ensure`,
      // or `stop` — and this keeps a retirement nobody awaits from surfacing as an
      // unhandled rejection.
      void retiring.catch(() => undefined)
      this.retiring = retiring
      this.retiringChild = current
    }
    for (const waiter of waiters) waiter.reject(error)
  }

  /** SIGTERM, a bounded grace, then SIGKILL — and both waits are bounded.
   *
   * `kill()` returns once the signal is sent, and a child that ignores SIGTERM is
   * still running when it does. A daemon that has stopped answering can stop taking
   * signals too, and while it lives it holds the state-directory `flock`; the lock is
   * the child's, not this object's, so a successor started in that window exits 3 with
   * `state_dir_locked` and every later turn fails. The grace is the time a healthy
   * daemon needs to leave; past it SIGKILL is the only thing that ends a wedged one.
   * The promise resolves on the exit, which is the moment the lock is released.
   *
   * The wait *after* SIGKILL is bounded as well. Waiting on `child.exited` with no
   * bound turns an unkillable child into a permanent wedge of the whole transport:
   * `retiring` would never settle, and every later `ensure` would queue behind it
   * forever. When the reap bound expires the retirement fails by name instead, so the
   * next spawn does not silently proceed over a lock that may still be held. */
  private retire(child: Child): Promise<void> {
    // The escalation record below is dated from here, so the number it carries is the
    // time the child was given, not the time a reader got around to the line.
    const signalledAt = Date.now()
    try {
      child.kill()
    } catch {
      // already gone
    }
    return this.exitWithin(child, KILL_GRACE_MS).then(async (exited) => {
      if (exited) return
      // The window closing is not the same fact as the child still being there: it can die
      // in the instants between the deadline and this line, and `gone()` can answer "alive"
      // for a corpse nobody has collected yet, because a zombie still answers
      // `kill(pid, 0)`. So the child gets one settle to be noticed gone, and only a child
      // that is still there afterwards is recorded as escalated: a record written for a
      // child that left by itself is a false event in a log scan's history.
      if (await this.exitWithin(child, ESCALATION_SETTLE_MS)) return
      if (this.gone(child)) return
      try {
        child.kill("SIGKILL")
      } catch {
        // already gone
      }
      // The same machine-checkable form checks/journal.ts emits, on the same stream
      // (stderr, through `log`): an escalation is one event and a log scan must not have
      // to parse two dialects of it — a sentence here and a record there.
      log(`retire: escalated pid=${child.pid} after=${Date.now() - signalledAt}`)
      if (!(await this.exitWithin(child, KILL_REAP_MS))) {
        throw new Error(
          `the backend survived SIGKILL for ${KILL_REAP_MS}ms and cannot be retired; ` +
            `it may still hold the state-directory lock, so no successor was spawned`,
        )
      }
    })
  }

  /** Resolves `true` when the child exits inside the window, `false` when it outlives it.
   *
   * The exit can arrive as a rejection — a child killed by a signal reports that way — and
   * the question this answers is the same either way: has it left? A rejected wait is
   * decided from the child itself, the way `gone` decides it everywhere else, because a
   * rejection left unattached would surface as an unhandled rejection in whatever hosts the
   * shim, on the one path whose whole workload is signal-killed children. */
  private exitWithin(child: Child, ms: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), ms)
      child.exited.then(
        () => {
          clearTimeout(timer)
          resolve(true)
        },
        () => {
          clearTimeout(timer)
          resolve(this.gone(child))
        },
      )
    })
  }

  /** True when the child is gone, which is the instant its state-directory `flock` is
   * released. The lock belongs to the child, not to this object, so a retirement that
   * failed its reap bound is a reason to refuse a successor only while the child is
   * still there: a child that dies afterwards has already given the lock back.
   *
   * The test is transient, and deliberately left that way: a child that has exited but
   * not yet been collected still answers `kill(pid, 0)`, and a recycled pid answers for
   * a stranger, so this can read a dead child as alive. Nothing is corrupted by the
   * wrong answer — the turn fails by the retirement's name once, and the next turn's
   * `ensure` looks again and finds the exit that has by then landed. Recovery is the
   * next turn, so the mechanism is not made to guess which truth is current. */
  private gone(child: Child | null): boolean {
    if (child === null) return true
    if (child.exitCode !== null || child.signalCode !== null) return true
    try {
      process.kill(child.pid, 0)
      return false
    } catch (error) {
      // `ESRCH` is "no such process"; any other refusal (`EPERM`) means it is still there.
      return (error as { code?: unknown }).code === "ESRCH"
    }
  }

  /** One reply per request: a line nobody is waiting for is a protocol fault, not
   * something to buffer — buffering it would hand it to the next request. */
  private deliver(reply: unknown) {
    const waiter = this.waiters.shift()
    if (waiter) {
      waiter.resolve(reply)
      return
    }
    this.fail(this.process, new Error("the backend wrote a reply that no request was waiting for"))
  }

  private async ensure(): Promise<void> {
    // A turn queued behind another reaches this after `stop` resolved. Spawning here
    // would start a child the disposed shim can never retire, holding the state
    // directory's `flock` against the next session: the turn fails by name instead.
    this.refuseIfStopped()
    if (this.process) return
    // A child that was dropped is not necessarily gone: it may be ignoring SIGTERM
    // while it still holds the state-directory lock. `retire` ends it and resolves on
    // its exit, and the exit is what releases the lock, so the successor is spawned
    // after that and never before.
    const retiring = this.retiring
    if (retiring !== null) {
      try {
        await retiring
      } catch (error) {
        // The reap bound bounds the wait, not the child. A child that dies after it
        // still releases the lock, so the retirement is re-examined: refusing a
        // successor for a lock nobody holds would fail every later turn for good.
        if (!this.gone(this.retiringChild)) throw error
      }
      this.retiring = null
      this.retiringChild = null
    }
    if (this.process) return
    // The retirement above is a wait, and `stop` can land inside it: the turn that was
    // already running when the shim was disposed may finish, but it must not spawn.
    this.refuseIfStopped()
    // A predecessor for the same state directory may still be shutting down. Its exit
    // is what releases the `flock`, so this child waits for it rather than racing it
    // into `state_dir_locked`.
    const handover = this.handover
    if (handover !== null) {
      this.handover = null
      await handover.catch(() => undefined)
      this.refuseIfStopped()
      if (this.process) return
    }
    // O1: `--settings` is unconditional. The daemon requires it and refuses to start
    // without one; the shim resolves the path before it gets here, so this child never
    // runs the daemon's compiled constants. The path is absolute, so the child's cwd
    // cannot change which policy is read.
    const argv = [this.bin, this.stateDir, "--settings", this.settingsFile]
    const process = spawnBackend(argv)
    this.process = process
    this.buffer = ""
    // Both of these run for as long as the child does, and both end in `fail`, which is
    // also the sink for the rejection each can leave behind: no promise here is dropped
    // into the host's unhandled-rejection report.
    void this.pump(process).catch((error) => this.fail(process, asError(error)))
    void process.exited.then(
      (code) =>
        this.fail(
          process,
          // Exit 3 is the state-directory lock and nothing else: the daemon takes the
          // lock before a session exists and exits 3 when it cannot (`project/src/main.rs`,
          // the `state_dir_lock` arm; a settings file it cannot read exits 2 instead). The
          // named error is what lets a caller say which directory is contended, and lets an
          // operator tell a lock apart from a crash. Every other exit stays a plain one.
          code === 3
            ? new DaemonError(
                "state_dir_locked",
                `the state directory ${this.stateDir} is held by another daemon, so this one refused to start`,
              )
            : new Error(`the backend exited with code ${code}`),
        ),
      () =>
        this.fail(
          process,
          new Error(
            this.gone(process)
              ? `the backend was ended by signal ${process.signalCode ?? "unknown"}`
              : "the backend's exit could not be observed",
          ),
        ),
    )
  }

  private async pump(process: Child): Promise<void> {
    const reader = (process.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (this.process !== process) return
      this.buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const newline = this.buffer.indexOf("\n")
        if (newline === -1) break
        const line = this.buffer.slice(0, newline).trim()
        this.buffer = this.buffer.slice(newline + 1)
        if (!line) continue
        let reply: unknown
        try {
          reply = JSON.parse(line)
        } catch {
          // A line that is not JSON cannot be matched to a request, and leaving it
          // in the stream would shift every later reply.
          this.fail(process, new Error(`the backend wrote a line that is not JSON: ${line.slice(0, 120)}`))
          return
        }
        this.deliver(reply)
      }
    }
  }
}

/** One daemon per state directory, shared by every session in this process — and by
 * every evaluation of this module in it.
 *
 * The daemon takes an exclusive advisory lock on `<state_dir>/.lock` for its whole
 * life. The host calls `setup` once per session, so a `Backend` built inside `setup`
 * is a daemon per session: the first session's child takes the lock, and every later
 * session's child exits `3` with `state_dir_locked` before it answers a single
 * request — for as long as both sessions live. That is not a lock worth fighting;
 * it is the wrong number of daemons.
 *
 * One daemon serves many sessions by design: every request carries its `session` id
 * and the daemon keys its journals by it, so two sessions on one child is the
 * daemon's own shape (see `sessions: HashMap<String, Session>`). The plugin therefore
 * keeps one backend per (binary, state directory, settings file) and counts the
 * sessions leasing it. The last lease released stops the child, so a directory is
 * never inherited half-used by a later session; a `stop` while another session still
 * holds a lease is a no-op for that child.
 *
 * The host may evaluate this module more than once: OpenCode 2.2.5's plugin loader
 * drops `require.cache` and re-imports the entrypoint when the same plugin is reached
 * through a second location service. Module-local maps are therefore per evaluation,
 * not per process — the first evaluation's child takes the lock, and the second
 * evaluation's child cannot see that lease and exits `3` with `state_dir_locked`.
 * The registry below is anchored on `globalThis` under a versioned `Symbol.for` key,
 * which independently evaluated copies of this module share in one realm. A second
 * module would not work: the loader recursively invalidates local imports. If a host
 * ever evaluates plugins in separate workers, `globalThis` is not shared and a broker
 * is required; the lock still fails closed rather than corrupting one directory.
 *
 * This does not widen admission: each turn still asks the daemon and is admitted,
 * refused or reported unmanaged on that answer. It only stops the shim from asking
 * a directory it has already locked itself. */
const REGISTRY_KEY = Symbol.for("folder-oc2.plugin-registry.v1")
type BackendEntry = { backend: Backend; leases: number }
type PluginRegistry = {
  backends: Map<string, BackendEntry>
  leaseOf: WeakMap<Backend, string>
  handovers: Map<string, Promise<void>>
  events: Map<string, EventLog>
}

function pluginRegistry(): PluginRegistry {
  const host = globalThis as any
  const existing = host[REGISTRY_KEY] as PluginRegistry | undefined
  if (existing !== undefined) return existing
  const created: PluginRegistry = {
    backends: new Map(),
    leaseOf: new WeakMap(),
    handovers: new Map(),
    events: new Map(),
  }
  host[REGISTRY_KEY] = created
  return created
}

const registry = pluginRegistry()
const backends = registry.backends
const leaseOf = registry.leaseOf
/** The retirement of a retired backend, per key. A successor acquired in that window
 * inherits it and waits for the exit — the instant the `flock` is released — before it
 * spawns. Without this, releasing the last lease and immediately opening a session on
 * the same directory is a race the daemon's lock wins. */
const handovers = registry.handovers

/** The key one daemon is shared under: the binary, the absolute state directory and
 * the settings file are all part of the daemon's identity, so a change to any of
 * them is a different child. */
function leaseKey(bin: string, stateDir: string, settingsFile: string): string {
  return [bin, stateDir, settingsFile].join("\u0000")
}

/** The backend for this state directory, shared with every session that resolved the
 * same directory, binary and settings file. */
export function acquireBackend(bin: string, stateDir: string, settingsFile: string): Backend {
  const key = leaseKey(bin, stateDir, settingsFile)
  const existing = backends.get(key)
  if (existing !== undefined) {
    existing.leases += 1
    info(`sharing the daemon for ${stateDir} (${existing.leases} sessions)`)
    return existing.backend
  }
  const backend = new Backend(bin, stateDir, settingsFile)
  const handover = handovers.get(key)
  if (handover !== undefined) backend.awaitHandover(handover)
  backends.set(key, { backend, leases: 1 })
  leaseOf.set(backend, key)
  return backend
}

/** Give one lease back. The child is stopped only when no session holds it any more,
 * and the entry goes with it so the next session spawns a fresh daemon. */
export function releaseBackend(backend: Backend): void {
  const key = leaseOf.get(backend)
  if (key === undefined) return
  const entry = backends.get(key)
  if (entry === undefined || entry.backend !== backend) return
  entry.leases -= 1
  if (entry.leases > 0) return
  backends.delete(key)
  leaseOf.delete(backend)
  const stopping = backend.stop()
  handovers.set(key, stopping)
  void stopping
    .catch(() => undefined)
    .then(() => {
      if (handovers.get(key) === stopping) handovers.delete(key)
    })
}

/** One event writer per resolved log path in this realm.
 *
 * `EventLog` keeps its next sequence number in the instance. Two module evaluations
 * that each called `EventLog.open(stateDir)` would keep private counters over one
 * file, so interleaved appends could duplicate or regress `seq`. The writer is cached
 * beside the backend registry, which independently evaluated copies share. */
export function sharedEventLog(stateDir: string): EventLog {
  const path = join(resolve(stateDir), "plugin-events.jsonl")
  const existing = registry.events.get(path)
  if (existing !== undefined) return existing
  const created = EventLog.open(stateDir)
  registry.events.set(path, created)
  return created
}

/** `event.messages` arrives `unknown` at the boundary — the host's own types are not
 * this plugin's to check — and a value of the wrong shape, turned into `[]`, would take
 * the empty branch, so the host would be told its message array was empty — something
 * it never sent — instead of what it did send. A present value of the wrong shape is
 * refused by name here; a missing field is left to that branch, which is the honest
 * reading of a host that sent no array at all. */
function messagesOf(value: unknown): ReadonlyArray<Message> {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    const shape = value === null ? "null" : typeof value
    throw new Refusal(
      "host_invalid",
      `the host's message list is ${shape}, not an array of messages (field: event.messages); the request cannot be ` +
        `measured, so the turn is refused here rather than admitted as an empty history`,
      { field: "event.messages", shape },
    )
  }
  return value
}

/** Plain row projection: the id and the row exactly as OC2 holds it. */
export function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({
    id: String(message?.id ?? ""),
    type: String(message?.type ?? "unknown"),
    raw: message,
  }))
}

/** C5 emergency ladder: why a digest was taken.
 *
 * Steps 2 and 5 of the ladder both digest, and only the daemon can say whether the
 * span was the last thing left (`necessity`) or merely the cheapest next move there
 * was (`expedience`). The shim does not choose a reason, so it does not invent one:
 * a move that carries none contributes nothing, and an absent reason stays absent. */
function digestReasons(moves: ReadonlyArray<Record<string, unknown>> | undefined): string[] {
  const reasons: string[] = []
  for (const move of moves ?? []) {
    if (move === null || typeof move !== "object") continue
    if ((move as { kind?: unknown }).kind !== "digest") continue
    const why = (move as { why?: unknown }).why
    if (typeof why === "string" && why.length > 0 && !reasons.includes(why)) reasons.push(why)
  }
  return reasons
}

/** Context windows, read once at load. A missing window is not an error: without
 * one there is no budget, and the hook manages nothing for that model. */
async function windowsOf(ctx: any): Promise<Map<string, number>> {
  const windows = new Map<string, number>()
  try {
    const list = await ctx.model?.list?.()
    const models = Array.isArray(list) ? list : Array.isArray(list?.data) ? list.data : Array.isArray(list?.models) ? list.models : []
    for (const model of models) {
      const context = Number(model?.limit?.context ?? model?.model?.limit?.context ?? 0)
      if (!context) continue
      const key = `${String(model?.providerID ?? "")}/${String(model?.id ?? "")}`
      windows.set(key, context)
    }
  } catch (error) {
    log(`model list unavailable: ${detailOf(error)}`)
  }
  return windows
}

function modelKey(model: any): string {
  return `${String(model?.providerID ?? "")}/${String(model?.id ?? "")}`
}

/** The request body as the wire sends it, or `null` when the array cannot be
 * serialised. Computed once per turn: the freshness identity and the retry key both
 * describe this exact serialisation. */
function serialiseBody(messages: ReadonlyArray<Message>): string | null {
  try {
    return JSON.stringify(messages) ?? ""
  } catch {
    return null
  }
}

/** A monotonic token for arrays no serialiser can read. See `contentIdentity`. */
let unreadable = 0

/** Identity of the array a `Measurement` describes: its row count, its serialised
 * length and a 64-bit hash of that serialisation. `measure` counts characters, so
 * two arrays behave alike when their ids changed but their lengths match — and so
 * does one whose text changed under the same id, with its id-less body and overhead
 * held constant. Only the content tells them apart, and the content is what the
 * field must describe: the triple is sent, so it must describe the array it is sent
 * with (`checks/hook.ts`, D1). Built from the same serialisation `preparedKey`
 * keys the retry on, so the turn stringifies exactly once. */
function contentIdentity(messages: ReadonlyArray<unknown>, body: string | null): string {
  if (body === null) {
    // A body that cannot be serialised cannot be described either, so this turn
    // gets a token that matches nothing stored — including another unreadable
    // array — and nothing is ever served stale for it.
    unreadable += 1
    return `unreadable\u0000${messages.length}\u0000${unreadable}`
  }
  return `${messages.length}\u0000${body.length}\u0000${Bun.hash(body).toString(16)}`
}

/** Characters carried by messages the projection cannot name — a checkpoint, a
 * system notice, anything the host appended after the rows were read. The daemon
 * cannot see them, so they are subtracted from the target it is given.
 *
 * N1: not every id-less message is carried. When the host settles a tool call it
 * lowers the result into its own `role:"tool"` message with no id, while the call
 * itself lives on the id-bearing assistant row — and the daemon bills that result
 * as the tool part of that row. Counting it here as well subtracted the same
 * characters twice: over 20 turns of the production replay the target fell from
 * 161249 to 1 while the array had barely grown, and every later turn was refused
 * at a budget no fold could reach. A lowered result is therefore *not* carried
 * when every result in it answers a call owned by an id-bearing message of this
 * same array; anything genuinely unowned — a lone notice, a result whose call the
 * host dropped — is still subtracted, because the daemon still cannot bill it.
 *
 * A message that mixes owned and unowned results is counted whole: the filter is
 * per message, not per part. That errs toward subtracting too much rather than too
 * little, so the target is never raised above what the daemon can bill — a mixed row
 * costs budget headroom, never admission safety.
 *
 * Throws `Unmeasurable` exactly as `measuredChars` does. This used to answer 0 for
 * anything that would not measure, which made the guard at the target unstateable:
 * a zero is a size, and standing in an unmeasurable remainder with one would raise
 * the target for exactly the body the counters refuse. The same value in the same
 * array is measured whole before this is called, so callers see one cause twice and
 * give one refusal. */
function carriedChars(messages: ReadonlyArray<Message>): number {
  // Call ids the daemon can attribute: a tool call is billed with the message that
  // carries it, and only an id-bearing message can be named in a projection.
  const owned = new Set<string>()
  for (const message of messages) {
    if (typeof message?.id !== "string" || message.id.length === 0) continue
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string" && part.id.length > 0) owned.add(part.id)
    }
  }
  const unbound = messages.filter((message) => {
    if (typeof message?.id === "string" && message.id.length > 0) return false
    const parts = message?.content ?? []
    const lowered =
      message?.role === "tool" &&
      parts.length > 0 &&
      parts.every(
        (part) => part?.type === "tool-result" && typeof part.id === "string" && owned.has(part.id),
      )
    return !lowered
  })
  // Measured the way the counters measure: a base64 image inside a carried
  // message is one flat image, not a megabyte of prose. Nothing carried measures
  // nothing: measuring the empty array would bill its own brackets.
  return unbound.length === 0 ? 0 : measuredChars(unbound)
}

/** Identity of one prepared request.
 *
 * P6: after a transport retry the host asks again with the same body, and the
 * shim must not take a second move for it. Session, body length and a 64-bit hash
 * of the body — a collision would have to repeat the session and the exact length
 * as well, which a retry cannot do and a different request will not.
 *
 * A retry also repeats the model, agent, system prompt, tools and fork. A request that changes
 * one of them is another request, even over the same messages: a handoff may have to switch on it. */
function preparedKey(sessionID: string, body: string | null, model: string, event: any): string {
  // A body that cannot be serialised has no bytes to key on; the retry arm gets
  // the empty body's key, exactly as it did when the serialiser wrote `""`.
  const text = body ?? ""
  const facts = digestOf([model, event?.agent, event?.system, event?.tools, event?.forked === true])
  return `${sessionID}\u0000${text.length}\u0000${Bun.hash(text).toString(16)}\u0000${facts}`
}

/** The one entry kind an envelope wraps.
 *
 * Everything else passes through the envelope pass untouched: an entry that
 * carries no block text has nothing to frame, and rewriting it would be this
 * module editing a record the daemon priced. */
const wrapsInEnvelope = (entry: ProjectionEntry): entry is Extract<ProjectionEntry, { kind: "summary" }> =>
  entry.kind === "summary"

/** The guide: this module's own retrieval text, placed once, outside every frame. */
const isGuide = (entry: ProjectionEntry): boolean => entry.kind === "guidance"

/** Wrap any summary that arrives without the envelope.
 *
 * The daemon never renders a projection: it prices the envelope from the same text
 * (`protocol/checkpoint-envelope.txt`) and bills the bytes. So this is the only
 * place a block becomes text, and a condensed record is never placed as bare
 * model-written text.
 *
 * `shared` is the policy's `shared_guidance`. At 1 each block carries the head
 * alone and the retrieval guidance moves out of every envelope into one guide
 * element placed before the first block — outside all of them, so a projection
 * states it once however many blocks it has. A projection with no block carries
 * no guide, and a projection that already carries one is left as it is: running
 * this twice must not state the guidance twice.
 *
 * Exported because the check has to drive this exact predicate: a copy in the
 * check would pass with this function deleted. */
export function enveloped(
  projection: ReadonlyArray<ProjectionEntry>,
  account?: string,
  shared = false,
): ProjectionEntry[] {
  const already = projection.some(isGuide)
  const wraps = projection.some(
    (entry) =>
      wrapsInEnvelope(entry) &&
      !hasCheckpointEnvelope(typeof entry.text === "string" ? entry.text : "", checkpointHandle(entry.block)),
  )
  let guide = shared && !already && wraps
  let placed = false
  const out: ProjectionEntry[] = []
  for (const entry of projection) {
    if (!wrapsInEnvelope(entry)) {
      out.push(entry)
      continue
    }
    if (guide) {
      guide = false
      out.push({ kind: "guidance", text: checkpointGuide() })
    }
    const text = typeof entry.text === "string" ? entry.text : ""
    if (hasCheckpointEnvelope(text, checkpointHandle(entry.block))) {
      out.push(entry)
      continue
    }
    // The account describes the projection, not one record in it, so it is placed
    // once — under the first summary — rather than repeated under each.
    const line = placed ? undefined : account
    placed = true
    out.push({ ...entry, text: checkpointEnvelope(checkpointHandle(entry.block), text, line, shared) })
  }
  return out
}

/** How many host rows the fold account says this projection removed.
 *
 * `covers` is the daemon's own account of what each summary stands for, and it is
 * the number the chat notice and the model's account are about. When no entry
 * carries one, the fallback is the length delta between the request and what it
 * materialises to — corrected for the entries this module adds, because a guide is
 * not a folded row and the delta cannot tell an entry it added from a row a fold
 * removed.
 *
 * `bare` is the projection as it will actually be placed (`enveloped`), and
 * every entry that stands beside a row rather than in place of one is a message
 * in `probe`, so the delta is short by exactly those entries and the correction
 * is their count in `bare`. The count is about rows the fold *replaced*: an
 * entry the daemon emits beside the transcript instead of in place of it is not
 * one of them, and belongs in this function rather than in the caller.
 *
 * Two kinds stand beside: the guides this module adds, and a caller's
 * augmentation. Counting only the guides would charge the augmentation — an
 * entry that came from the daemon and replaces no row — to the fold account, and
 * the notice would then name rows the fold never removed. With no augmentation
 * in the projection the count is the guide delta the earlier form produced, so a
 * projection that carries none is unaffected. */
export function removedRowsOf(
  projection: ReadonlyArray<ProjectionEntry>,
  bare: ReadonlyArray<ProjectionEntry>,
  messages: ReadonlyArray<Message>,
  probe: ReadonlyArray<Message>,
): number {
  const beside = bare.filter((entry) => entry.kind === "guidance" || entry.kind === "augmentation").length
  return coveredRowsOf(projection) || messages.length - probe.length + beside
}

/** How many host rows a projection's summaries stand for.
 *
 * A fold replaces N rows with one, so a length delta under-counts by the one row
 * that survives and reports zero when a summary lands in the place of a single
 * row. `covers` is the daemon's own account of what each summary stands for, which
 * is the number both the chat notice and the model's account are about. */
export function coveredRowsOf(projection: ReadonlyArray<ProjectionEntry>): number {
  let rows = 0
  for (const entry of projection) {
    if (!wrapsInEnvelope(entry)) continue
    if (Array.isArray(entry.covers)) rows += entry.covers.length
  }
  return rows
}

function violationsDetail(violations: ReadonlyArray<Violation>): string {
  return violations
    .slice(0, 4)
    // The rule and the sentence: DECISIONS.md reserves the wording the user sees
    // for a host-invalid refusal ("duplicate assistant message", "empty message
    // array"), and it lives on the violation's detail, so it is carried here
    // rather than restated. The prefix stays intact for anything matching on
    // `<rule> at message <n>`.
    .map(
      (violation) =>
        `${violation.rule} at message ${violation.message}${violation.callId ? ` (${violation.callId})` : ""}: ${violation.detail}`,
    )
    .join("; ")
}

/** A structurally invalid host array is refused with evidence that the defect
 * predates this adapter: the verdict, the offending call ids and their part state,
 * the row ids, and the fact that no projection was applied. Never repaired — a
 * synthesised tool result would be this hook inventing a conversation. */
function hostInvalid(violations: ReadonlyArray<Violation>, messages: ReadonlyArray<Message>): Refusal {
  return new Refusal(
    "host_invalid",
    `the request OpenCode built is structurally invalid before any projection ` +
      `(${violationsDetail(violations)}); the provider would reject it, so this turn is refused ` +
      `here and nothing was dispatched`,
    {
      violations,
      rowIds: messages.map((message) => message?.id ?? null).filter((id): id is string => typeof id === "string"),
      parts: violations.map((violation) => ({ rule: violation.rule, callId: violation.callId, partId: violation.partId })),
      projectionApplied: false,
      host: `opencode (version ${String((globalThis as any)?.process?.env?.OPENCODE_VERSION ?? "unknown")})`,
    },
  )
}

/** Why a commit's outcome is unknown, as a closed code (see `FoldOutcome.code`). */
export type UnresolvedCode = "post_commit" | "floor" | "commit_unresolved" | "session_capacity" | "no_reply"

export interface FoldOutcome {
  readonly result: "committed" | "abandoned" | "unresolved"
  readonly detail?: string
  /** Set when the summariser returned empty text after retry so the loop degrades cleanly. */
  readonly empty?: boolean
  /** Set on an unresolved commit: a code from a closed set. The daemon's own message is
   *  never carried here, so refusals and the event log cannot leak what it said. */
  readonly code?: UnresolvedCode
  /** The post-commit projection the commit reply carried, when the reply carried
   *  one as an array. `undefined` means the reply said nothing this shim can
   *  dispatch, and the caller re-syncs against the history the commit wrote. */
  readonly projection?: ReadonlyArray<ProjectionEntry>
  /** The host's own class for a failed model move (E4), carried so the refusal a
   *  `summariser_unavailable` terminal produces names what actually went wrong. */
  readonly failure?: Failure
}

/** What a fold actually covers, read from the reply in one place.
 *
 * R50: a fold's identity is the `sources` it names — the ordered row ids a commit
 * consumes. The daemon always sends them (`project/src/main.rs:3612-3625` builds
 * `"sources": shown.clone()`; `span` is derived from them and is "never
 * authoritative"), so an absent or empty `sources` is a malformed proposal, not a
 * span-keyed one. It is refused by name rather than given an identity the daemon
 * never stated: the old span fallback let two source-less folds over one span share
 * a key and reported the second as a repeated span.
 *
 * `span` stays what the wire says it is — a two-id descriptor `[first, last]` for
 * evidence and display, never a key. */
export type FoldCoverage = ReturnType<typeof foldCoverage>

export function foldCoverage(fold: NonNullable<SyncReply["fold"]>): {
  readonly sources: ReadonlyArray<string>
  readonly span: ReadonlyArray<string> | null
  readonly key: string
  readonly count: number
} {
  const sources = (fold.sources ?? []).map(String).filter((id) => id.length > 0)
  const rawSpan = (fold.span ?? []).map(String).filter((id) => id.length > 0)
  const span = rawSpan.length > 0 ? rawSpan : null
  if (sources.length === 0) {
    throw new Refusal(
      "fold_malformed",
      `the daemon proposed fold ${String(fold.token)} with no usable sources; a fold's identity is the ordered row ids ` +
        `it consumes and this proposal names none, so it is refused rather than given a key from ` +
        `${span === null ? "an empty span either" : `its ${span.length}-row span (${span.join(",")}), which is a descriptor and not an identity`}`,
      { fold_token: fold.token, sources: fold.sources ?? null, span: span ?? null, prompt: fold.prompt ?? null },
    )
  }
  return { sources, span, key: sources.join(","), count: sources.length }
}

/** How many sections this proposal divides its one answer into.
 *
 * This count is the whole of what the shim knows about batching, and it knows it
 * only to tell two shapes apart: two or more sections is a batch, exactly one is
 * the single-summary fold the daemon falls back to over the same rows, and none is
 * a rollup or a daemon that predates the field — both unbatched. A rollup covering
 * rows a batch covered would share their key too, so the count has to be read
 * rather than inferred from the fold's shape elsewhere. */
function foldSections(fold: NonNullable<SyncReply["fold"]>): number {
  return fold.units?.length ?? 0
}

/** One summary model call, while it has not settled.
 *
 * `generateText` has no abort to give it: the runtime's stateless generate builds
 * its request from `{prompt, model}` alone, and nothing in the plugin-facing call
 * accepts a cancel. So a call the turn stopped waiting for keeps running to
 * completion — an orphan request the shim cannot recall. What it can still
 * guarantee is what an operator can observe, and this map is where that is held:
 *
 * - at most one fold per session is in flight, and a fold asks at most one summary
 *   call at a time, plus one duplicate when a call passes the wait limit
 *   (`askWithDuplicate`). A second fold proposed while the first is still running
 *   would be a second paid request racing it for the same journal, so the proposal
 *   is abandoned instead (the daemon gets its `abandon`, and the loop moves on to
 *   model-free work);
 * - a timeout stops the turn, not the request, and a late answer is landed rather
 *   than thrown away. The slot is released as the turn stops waiting, so one hung
 *   provider call cannot end that session's folding; the daemon keeps the proposal
 *   for its lease (`FOLD_LEASE`, the grace above `summariser_timeout_ms`), and an
 *   answer that arrives inside it is committed under the token the proposal was
 *   minted with. Outside the lease the daemon answers `no_fold` or `stale_fold` and
 *   the late answer is reported as released.
 *
 * Per evaluation of this module, like every other map here: the daemon registry is
 * anchored on `globalThis` because two evaluations must share one child, but a
 * generation belongs to the hook instance that started it.
 *
 * The limit this leaves is the orphan itself: after its slot is released it may
 * still be running, so a later fold can overlap a request the shim has already
 * stopped waiting for, and no abort exists to recall it. What that overlap cannot
 * do is write twice: the late commit carries the token the proposal was minted
 * with, so the daemon accepts it at most once and refuses it outright once the
 * proposal is released. */
interface Generation {
  readonly fold: string
  /** What the fold covers, so a late commit can record an unknown outcome the way an ordinary one does. */
  readonly coverage: FoldCoverage
  readonly started: number
  readonly work: Promise<unknown>
  /** Set when the turn stopped waiting. A settlement after this is late. */
  given: boolean
  /** Until when the daemon may still offer the proposal, set together with `given`. */
  offeredUntil?: number
  /** Ends when the call has settled and a late answer has been committed or dropped. */
  ended: Promise<void>
  /** Set when the daemon confirmed that the proposal has ended. A late answer is then dropped. */
  dropped?: boolean
}

const generations = new Map<string, Generation>()

/** How long the daemon keeps a proposal that is not committed: its `FOLD_LEASE`. */
const FOLD_LEASE_MS = 180_000

/** Path 5: transient model failures may be retried on the same span a bounded
 * number of times; deterministic failures and exhausted retries stay refused. */
const TRANSIENT_FOLD_FAILURES = new Set(["provider.rate-limit", "provider.internal", "provider.transport"])
const MAX_TRANSIENT_FOLD_RETRIES = 2
const MAX_CAPACITY_RETRIES = 2
const retryDelay = (attempt: number) => 100 * 2 ** attempt
const waitRetry = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// Only an explicit capacity response licenses a retry. The daemon checks the
// journal before applying a repeated token. Missing replies still need sync.
async function capacityCall<T>(call: (timeout: number) => Promise<T>, timeout: number, until: number,
  onWait?: (ms: number) => void): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call(attempt === 0 ? timeout : Math.max(1, Math.min(timeout, until - Date.now())))
    } catch (error) {
      const ms = retryDelay(attempt)
      if (!isDaemonError(error) || error.code !== "session_capacity" ||
          attempt >= MAX_CAPACITY_RETRIES || Date.now() + ms >= until) throw error
      const start = Date.now()
      await waitRetry(ms)
      onWait?.(Date.now() - start)
      if (Date.now() >= until) throw error
    }
  }
}

/** Register the call as this session's one generation, and settle it if the turn
 * had already stopped waiting.
 *
 * A settlement the turn is still waiting for is folded by `foldOnce` itself, which
 * is awaiting `work`; this handler only sees the ones that arrive after the turn
 * stopped. Those are not discarded any more: the daemon holds the proposal for its
 * lease, so the ordinary `commit` lands the answer if it still stands, and the log
 * says which of the two happened. */
function beginGeneration(deps: ContextDeps, sessionID: string, fold: string, coverage: FoldCoverage, work: Promise<unknown>): Generation {
  const generation: Generation = { fold, coverage, started: Date.now(), work, given: false, ended: Promise.resolve() }
  generations.set(sessionID, generation)
  const settled = async (value: unknown, failed: boolean): Promise<void> => {
    if (generations.get(sessionID) === generation) generations.delete(sessionID)
    if (!generation.given) return
    // Durations and the fold token only: the answer's text is never on a log line
    // (REVIEW-2026-11-13 F2).
    const ms = Date.now() - generation.started
    if (failed) {
      log(
        `fold ${generation.fold}: the summary model failed after ${ms} ms, after the turn stopped waiting; ` +
          `the proposal stays open for the rest of its lease`,
      )
      return
    }
    await landLateAnswer(deps, sessionID, generation, ms, value)
  }
  generation.ended = work
    .then(
      (value) => settled(value, false),
      () => settled(undefined, true),
    )
    .catch(() => log(`fold ${fold}: the late answer could not be landed`))
    .finally(() => {
      const { late } = detachedOf(deps)
      if (late.get(sessionID) === generation) late.delete(sessionID)
    })
  return generation
}

/** Commit a paid answer the turn had already stopped waiting for.
 *
 * The daemon keeps a proposal for `FOLD_LEASE` (180 s), the grace above
 * `summariser_timeout_ms`: an answer that arrives inside it is the summary this
 * fold paid for, so it is committed under the token the proposal was minted with.
 * An answer that arrives after the lease lands on a released proposal, and the
 * daemon's `no_fold`/`stale_fold` is reported as the release it is rather than as
 * a failure.
 *
 * No usage record and no notice here: the call's one record was written when the
 * turn stopped waiting, and the turn itself is already over. */
async function landLateAnswer(
  deps: ContextDeps,
  sessionID: string,
  generation: Generation,
  ms: number,
  value: unknown,
): Promise<void> {
  const fold = generation.fold
  const late = typeof (value as any)?.text === "string" ? (value as any).text.trim() : ""
  if (late.length === 0) {
    log(`fold ${fold}: the summary model settled after ${ms} ms with no text; there is nothing to land`)
    return
  }
  if (generation.dropped === true) {
    info(`fold ${fold}: the answer arrived after ${ms} ms, after the proposal was given back; the answer was discarded`)
    return
  }
  const landing = await landCommit(deps, sessionID, fold, generation.coverage, late)
  if (landing.result === "committed") {
    if (landing.alreadyHeld) {
      info(`fold ${fold}: the answer arrived after ${ms} ms and the journal already held it`)
      return
    }
    info(
      `fold ${fold}: the summary model answered after ${ms} ms, after the turn stopped waiting; ` +
        `the answer was landed with ${Array.from(late).length} chars`,
    )
    return
  }
  if (landing.result === "unresolved") {
    log(`fold ${fold}: the late answer's commit outcome is unknown (${landing.code}); the next sync reconciles it`)
    return
  }
  if (landing.code === "no_fold" || landing.code === "stale_fold") {
    info(`fold ${fold}: the answer arrived after ${ms} ms, after the proposal was released; the answer was discarded`)
    return
  }
  if (landing.code === "proposal_ended") {
    // A structural move ended the proposal: the token is released and nothing is recorded.
    info(`fold ${fold}: the answer arrived after ${ms} ms, after a structural move ended the proposal (proposal_ended); the answer was discarded`)
    return
  }
  log(`fold ${fold}: the late answer could not be committed`)
}

/** Every token an automatic fold may record as its reason.
 *
 * The resolver's closed set plus the host's three states it is never asked about. A reason
 * outside it would be a telemetry value nobody can group by, so the recorder refuses it and
 * carries the unknown token in `detail` instead of losing it. */
const KNOWN_REASONS: ReadonlySet<string> = new Set<string>([...HOST_REASONS, ...FALLBACK_REASONS])

/** One automatic-fold decision, as the event log carries it.
 *
 * One entry per fold attempt with the switch on — which is one `sync` reply's `fold`,
 * because a proposal is bought or declined once. `reason` is never a paraphrase: it is
 * the resolver's own `FALLBACK_REASONS` member, or a `HOST_REASONS` token for the two
 * states the resolver is never asked about (a batched proposal, a store that cannot be
 * read). `saved` is 1 only when a replacement was committed from the ledger: then no
 * summariser prompt was sent, and no later `usage` line exists to say so. On the
 * fallback path `saved` is 0 and the summariser's own `usage` line carries the call. */
function noteAutoFold(
  deps: ContextDeps,
  sessionID: string,
  note: {
    fold: string
    span: string | null
    rows: number
    sections: number
    decision: "resolved" | "fallback"
    stage: "span-facts" | "store" | "resolver" | "renderer" | null
    reason: string | null
    detail: string | null
    items: number | null
    head: number | null
    chars: number | null
    tokens: number | null
    bound: number | null
    saved: 0 | 1
    outcome: "committed" | "abandoned" | "unresolved" | null
    ms: number
  },
): void {
  const known = note.reason === null || KNOWN_REASONS.has(note.reason)
  deps.events?.append("auto_fold", sessionID, {
    ...note,
    reason: known ? note.reason : "evidence-malformed",
    detail: known
      ? note.detail
      : `unknown fallback token ${JSON.stringify(note.reason)}: ${note.detail ?? ""}`,
  })
}

/** Try the ledger before the model.
 *
 * Returns `null` when the summariser must write the text, and every such return records
 * why. The decision itself is `ledgerFold`'s (pure, over the facts the daemon stated,
 * the rows this turn holds and the records the store carries); this function owns the
 * three things a pure seam cannot: the switch, the store read and the commit.
 *
 * A resolved fold never calls `notice.start()` — the start line means a summary model
 * was called, and this is the one path where none was. */
async function autoFold(
  deps: ContextDeps,
  sessionID: string,
  fold: NonNullable<SyncReply["fold"]>,
  rows: ReadonlyArray<FoldRow>,
  notice: FoldTurn,
): Promise<FoldOutcome | null> {
  if (!deps.settings.auto_compression) return null
  const started = Date.now()
  const sources = Array.isArray(fold.sources)
    ? fold.sources.map(String).filter((id) => id.length > 0)
    : []
  const sections = foldSections(fold)
  const bound = typeof fold.bound_tokens === "number" ? fold.bound_tokens : null
  const base = {
    fold: fold.token,
    span: typeof fold.span_facts?.span === "string" ? fold.span_facts.span : null,
    rows: sources.length,
    sections,
    items: null,
    head: null,
    chars: null,
    tokens: null,
    bound,
  }
  const fallback = (
    stage: "span-facts" | "store" | "resolver" | "renderer",
    reason: string,
    detail: string,
  ): null => {
    noteAutoFold(deps, sessionID, {
      ...base,
      decision: "fallback",
      stage,
      reason,
      detail,
      saved: 0,
      outcome: null,
      ms: Date.now() - started,
    })
    return null
  }

  // A batch is several blocks in one proposal and a rollup names blocks, not rows: a
  // ledger replacement is a single replacement for one span's rows, so neither shape
  // has a text this seam could write. Both keep the summariser path.
  if (sections >= 2) {
    return fallback(
      "span-facts",
      "batched-fold",
      `the proposal is a batch of ${sections} units; a ledger replacement covers one span, so the summariser writes it`,
    )
  }
  if (fold.span_facts === undefined || fold.span_facts === null) {
    return fallback(
      "span-facts",
      "no-span-facts",
      "the proposal stated no span_facts; this daemon offers no ledger path for it",
    )
  }
  let records
  try {
    records = readStore(deps.projectDir ?? process.cwd()).records
  } catch (error) {
    return fallback(
      "store",
      "store-unreadable",
      `the ledger store could not be read: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  const decision = ledgerFold(fold, rows, records)
  if (decision.kind === "fallback") {
    return fallback(decision.stage, decision.reason, decision.detail)
  }
  const tokens = Math.ceil(decision.chars / 4)
  const resolved = {
    ...base,
    items: decision.refs.length,
    head: decision.head,
    chars: decision.chars,
    tokens,
  }
  info(
    `fold ${fold.token}: the ledger holds this span's findings (${decision.refs.length} records, ` +
      `head ${decision.head}, ${tokens} of ${bound ?? "?"} tokens); committing without a model call`,
  )
  const outcome = await commitFold(deps, sessionID, fold.token, foldCoverage(fold), decision.text, notice, {
    started,
    asked: typeof fold.summary_target_tokens === "number" ? fold.summary_target_tokens : undefined,
    allowed: bound ?? undefined,
    via: "ledger",
  })
  noteAutoFold(deps, sessionID, {
    ...resolved,
    decision: "resolved",
    stage: null,
    reason: null,
    detail: null,
    saved: 1,
    outcome: outcome.result,
    ms: Date.now() - started,
  })
  return outcome
}

/** A fold the turn started and did not wait for (`detached_folds`).
 *
 * The turn dispatches the array it already has and returns. The attempt runs through
 * `foldOnce`, so every rule the awaited path applies applies here too: the ledger
 * attempt, the summariser call under `summariser_timeout_ms`, the usage record, the
 * empty and failed abandonments, and the commit through the backend. The result
 * reaches the conversation through the next turn: the folded projection is the
 * switch, and the completion notice is written on the first turn that dispatches a
 * projection carrying the new block. Nothing here throws into the host. */
interface DetachedFold {
  readonly token: string
  readonly started: number
  readonly timeoutMs: number
  /** Settles when the attempt is over, with the outcome it reached. It never rejects: an unexpected
   * throw settles it as abandoned. */
  readonly done: Promise<FoldOutcome>
  /** Holds the summary request until the turn that started the fold has been sent and has begun its
   * answer. Present only with the handoff on, and absent when the fold was planned over the view already sent. */
  readonly gate?: TurnGate
}

/** How long a background fold waits for the turn it started before it asks for its summary anyway. */
const TURN_WAIT_MS = 30_000

/** The wait for the turn a background fold started. It ends on the turn's response, on the next context
 * call of the session, on a forced turn, on dispose, or on the timer, whichever comes first. Opening it
 * twice does nothing. */
interface TurnGate {
  readonly ready: Promise<void>
  open(): void
}

function turnGate(): TurnGate {
  let timer: ReturnType<typeof setTimeout> | undefined
  let settle: () => void = () => undefined
  const ready = new Promise<void>((resolve) => {
    settle = resolve
  })
  const gate: TurnGate = {
    ready,
    open: () => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      settle()
    },
  }
  timer = setTimeout(gate.open, TURN_WAIT_MS)
  return gate
}

/** Ends a session's wait for its turn, when a background fold of that session waits for one. */
function openTurnGate(deps: ContextDeps, sessionID: string): void {
  detachedOf(deps).running.get(sessionID)?.gate?.open()
}

/** Stops new background folds and ends every wait for a turn, so nothing is left waiting on a timer. */
export function stopDetached(deps: ContextDeps): void {
  if (deps.detached === undefined) return
  deps.detached.stopped = true
  for (const entry of deps.detached.running.values()) entry.gate?.open()
}

/** The completion notice a detached commit still owes the conversation. An empty
 * `handles` means the commit's projection was not carried, so the first projection
 * dispatched after it is the one that shows the fold. */
interface OwedNotice {
  readonly handles: ReadonlyArray<string>
  readonly rows: number
}

/** Per plugin instance. `stopped` is set on dispose: no new fold starts, and a running
 * one may finish or be dropped. */
export interface DetachedState {
  /** One running fold per session. */
  readonly running: Map<string, DetachedFold>
  /** Per session: the token whose attempt failed. It is not started again while the
   * daemon keeps offering it. */
  readonly failed: Map<string, string>
  /** Per session: the summary call a fold stopped waiting for, until it settles. The daemon keeps
   * its proposal and offers it again, and no second call is bought for it meanwhile. */
  readonly late: Map<string, Generation>
  /** Per session: the token whose wait limit has passed (`withinLimit`). The turn does not wait on that
   * token again, and the fold goes on in the background. */
  readonly capped: Map<string, string>
  /** Completion notices no request has carried yet, oldest first. A held view can wait through
   * more than one background commit, and each of them owes its own block. */
  readonly owed: Map<string, OwedNotice[]>
  /** Per session: the checkpoint handles in the last projection the daemon sent, by sync or by
   * commit. A commit reply lists the whole projection, so a block is new to the conversation
   * only when it is not in this set before the commit. Bounded: see `noteCarried`. */
  readonly known: Map<string, Set<string>>
  /** Per session: the estimated size of the last array dispatched and how many host rows it was
   * made from. A completion notice counts its "before" from it. Bounded like `known`. */
  readonly sent: Map<string, { readonly est: number; readonly rows: number }>
  stopped: boolean
}

function detachedOf(deps: ContextDeps): DetachedState {
  if (deps.detached === undefined) {
    deps.detached = { running: new Map(), failed: new Map(), late: new Map(), capped: new Map(), owed: new Map(), known: new Map(), sent: new Map(), stopped: false }
  }
  return deps.detached
}

/** The checkpoint handles in the last projection this session received, as a copy.
 * Taken before a commit, so the commit's own blocks can be told from the older ones it lists. */
function knownBlocks(deps: ContextDeps, sessionID: string): Set<string> {
  return new Set(detachedOf(deps).known.get(sessionID) ?? [])
}

/** Writes a session's entry in one of the detached state's maps, as its newest. The entry written
 * longest ago is forgotten first, beyond `SESSION_CAP`, except for a session with a fold running or
 * a handoff hold standing. A forgotten `known` is rebuilt by that session's next sync, and a
 * forgotten `sent` costs one estimate. A forgotten `failed` lets its token be offered again. A
 * forgotten `owed` loses the completion notice of a session that no request has shown for the last
 * 256 sessions to write; that loss is accepted. */
function rememberSession<V>(deps: ContextDeps, map: Map<string, V>, sessionID: string, value: V): void {
  writeSession(map, sessionID, value, (key) => detachedOf(deps).running.has(key) || deps.handoffState?.machine.current(key) != null)
}

/** Record the handles a projection carries, for `knownBlocks`. The set is replaced, not
 * added to, so it never holds more than the blocks one projection has. */
function noteCarried(deps: ContextDeps, sessionID: string, projection: ReadonlyArray<ProjectionEntry>): void {
  const state = detachedOf(deps)
  const known = new Set<string>()
  for (const entry of projection) {
    if (wrapsInEnvelope(entry)) known.add(checkpointHandle(entry.block))
  }
  rememberSession(deps, state.known, sessionID, known)
}

/** Start the offered fold in the background, unless one is already running for this
 * session, the token just failed, or the plugin is stopping. A re-offer of the token
 * that is already running starts nothing and is not abandoned. Returns the started
 * fold, or undefined when nothing started. `forced` skips only the "token just failed"
 * check: a turn that must wait for a fold starts it again rather than go without. */
function startDetachedFold(
  deps: ContextDeps,
  sessionID: string,
  fold: NonNullable<SyncReply["fold"]>,
  model: unknown,
  rows: ReadonlyArray<FoldRow>,
  coverage: ReturnType<typeof foldCoverage>,
  forced = false,
): DetachedFold | undefined {
  const state = detachedOf(deps)
  if (state.stopped || state.running.has(sessionID)) return undefined
  // No fold starts while a commit of this session is unresolved: its reconciliation comes first.
  if (lostCommits(deps).has(sessionID)) return undefined
  if (!forced && state.failed.get(sessionID) === fold.token) return undefined
  if (state.late.get(sessionID)?.fold === fold.token) return undefined
  const timeoutMs = deps.settings.summariser_timeout_ms
  const notice = new FoldTurn({
    record: (detail) => deps.events?.append("notice", sessionID, detail),
    show: (text) => deps.notify?.show(text, sessionID),
    shown: deps.notify != null,
  })
  let finish: (outcome: FoldOutcome) => void = () => undefined
  const done = new Promise<FoldOutcome>((resolve) => {
    finish = resolve
  })
  // With the handoff on, the summary is asked only after the turn that started this fold has been sent
  // and has begun its answer: only then is that turn's view in the provider's cache. When the view the
  // provider last received already holds the covered rows, the summary is planned over it now and needs
  // no wait. The gate is made here, before the first await, so a response that arrives early is not lost.
  const early = earlyPlanOf(deps, sessionID, fold, model)
  const gate = handoffOf(deps) !== undefined && early === undefined ? turnGate() : undefined
  const entry: DetachedFold = { token: fold.token, started: Date.now(), timeoutMs, done, gate }
  // Registered before the first await, so a second offer in the same tick sees it.
  state.running.set(sessionID, entry)
  const attempt = (async (): Promise<FoldOutcome> => {
    // The blocks the conversation already has, read before this commit lists its projection.
    const before = knownBlocks(deps, sessionID)
    const outcome = await foldOnce(deps, sessionID, fold, model, timeoutMs, notice, rows, gate, early)
    if (outcome.result === "committed") {
      const carried = outcome.projection ?? []
      // The notice owes only what this commit created: the blocks and rows it added, not the
      // older summaries its projection repeats.
      const created = carried.filter((entry) => wrapsInEnvelope(entry) && !before.has(checkpointHandle(entry.block)))
      const handles: string[] = []
      for (const createdEntry of created) {
        if (!wrapsInEnvelope(createdEntry)) continue
        const handle = checkpointHandle(createdEntry.block)
        if (!handles.includes(handle)) handles.push(handle)
      }
      // A fold that committed clears the failure its session may have recorded earlier.
      state.failed.delete(sessionID)
      rememberSession(deps, state.owed, sessionID, [...(state.owed.get(sessionID) ?? []), { handles, rows: coveredRowsOf(created) }])
      // Framed exactly as the next turn frames it: a summary is never sent bare, and the primed
      // bytes must be the bytes the conversation continues with.
      beginHandoff(deps, sessionID, enveloped(carried, undefined, deps.settings.shared_guidance === 1))
      notice.done()
      info(`fold ${fold.token}: committed in the background; the next turn that dispatches it writes the notice`)
      return outcome
    }
    notice.settle()
    if (outcome.result === "unresolved") {
      // The record is written by `landCommit`; the next sync reconciles the commit before anything else.
      log(`fold ${fold.token}: the commit's outcome is unknown (${outcome.code ?? "no_reply"}); the next sync reconciles it`)
      return outcome
    }
    rememberSession(deps, state.failed, sessionID, fold.token)
    info(`fold ${fold.token}: not committed in the background; it is not started again while offered`)
    return outcome
  })()
  attempt
    .catch(async (): Promise<FoldOutcome> => {
      // Logged by code only. The proposal is taken back so the daemon does not hold it.
      log(`fold ${fold.token}: the background attempt failed unexpectedly; abandoning it`)
      rememberSession(deps, state.failed, sessionID, fold.token)
      await abandonFold(deps, sessionID, fold.token)
      return { result: "abandoned", detail: "the background attempt failed unexpectedly" }
    })
    .then((outcome) => {
      // Whatever ended the attempt, nothing of it keeps waiting: its timer goes with it.
      gate?.open()
      if (state.running.get(sessionID) === entry) state.running.delete(sessionID)
      finish(outcome)
    })
  return entry
}

/** The running fold for this session, when one is in flight. */
function runningDetached(deps: ContextDeps, sessionID: string): DetachedFold | undefined {
  return deps.detached?.running.get(sessionID)
}

/** Wait for a running background fold for the rest of its timeout. A forced turn uses
 * this instead of starting a second model call beside it. */
async function waitForDetached(entry: DetachedFold): Promise<void> {
  // The fold is waiting for the turn that is waiting for it: the turn does not wait for its own answer.
  entry.gate?.open()
  const remaining = Math.max(0, entry.started + entry.timeoutMs - Date.now())
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, remaining)
  })
  try {
    await Promise.race([entry.done, expired])
  } finally {
    clearTimeout(timer)
  }
}

/** The owed completion notices whose blocks this projection carries, as one notice.
 * Taken once: a second dispatch of the same projection writes nothing.
 *
 * Commits reach the conversation in order, so a carried notice settles the older ones too: a
 * later summary may have merged their blocks, and those would otherwise be owed for ever. */
function takeOwedNotice(deps: ContextDeps, sessionID: string, projection: ReadonlyArray<ProjectionEntry>): OwedNotice | undefined {
  const owed = deps.detached?.owed.get(sessionID)
  if (owed === undefined || owed.length === 0) return undefined
  // Every block the commit created must be in the projection being dispatched: one older
  // block in it says nothing about the new one. An owed record with no handles waits for any
  // projection, as it always has.
  const carried = new Set(projection.filter(wrapsInEnvelope).map((entry) => checkpointHandle((entry as { block: number }).block)))
  const last = owed.findLastIndex((notice) => notice.handles.every((handle) => carried.has(handle)))
  if (last < 0) return undefined
  const taken = owed.slice(0, last + 1)
  const rest = owed.slice(last + 1)
  if (rest.length > 0) deps.detached?.owed.set(sessionID, rest)
  else deps.detached?.owed.delete(sessionID)
  return {
    handles: [...new Set(taken.flatMap((notice) => notice.handles))].filter((handle) => carried.has(handle)),
    rows: taken.reduce((sum, notice) => sum + notice.rows, 0),
  }
}

/** The staged handoff for one plugin instance (`handoff: "on"`). The machine in
 * `handoff.ts` decides; this state holds what the host and the summary call need
 * around it. Created by `wireHandoff`, so with the option off none of it exists. */
export interface HandoffState {
  readonly machine: Handoff
  /** Whether a commit's new view holds the old one while it is primed ("on"). "view" never holds: the
   * conversation switches on the next request. */
  readonly holds: boolean
  /** Sessions whose requests have passed `http.request`: the only route a summary may use. */
  readonly routes: Set<string>
  /** What each session last dispatched: its anchor, the projection entries sent (empty
   * when the host's own array was sent), the host rows it was built over, and the gate
   * the dispatch passed. `entries` becomes the primed projection after a successful prime. */
  readonly last: Map<string, Dispatch>
  /** What each session's provider last received, by the exit that sent it. Unlike `last`, it is never a
   * candidate that was not sent. A session whose last array cannot be stated as rows and entries has no
   * record here. */
  readonly sent: Map<string, Dispatch>
  /** A hold in flight: the old projection it keeps sending, and its prime ticket. */
  readonly held: Map<string, { old: ProjectionEntry[]; ticket: Ticket }>
  /** Sessions whose hold ended by a prime and is still in the machine until the next
   * call drops it. A new commit must drop it before it can begin a hold of its own. */
  readonly primedEnded: Set<string>
}

/** One dispatch: the rows an array was built over, the projection entries it shows, and the gate it passed. */
export interface Dispatch {
  readonly anchor: Anchor
  /** Settled by a prime: the primed projection replaces the one this dispatch shows. */
  entries: ProjectionEntry[]
  readonly messages: ReadonlyArray<Message>
  readonly fits: (array: ReadonlyArray<Message>) => boolean
}

/** What one session's window has room for, as the last admitted turn measured it. */
interface SummaryRoom {
  readonly limit: number
  readonly margin: number
  readonly kind: CountOptions["kind"]
  readonly framingBytes: number
  readonly calibration: Calibration
}

/** One request to a summary model, from the moment it is made. */
interface SummaryAttempt {
  readonly started: number
  /** The model reference that served it, variant included, as far as the plugin can tell. */
  model: unknown
  /** The output limit written into the request, or null when none was. */
  limit: number | null
  /** The plugin's own hook stopped the request before it left: nothing was asked and nothing is recorded. */
  withheld: boolean
  /** The one duplicate a fold may ask when a call passes the wait limit (`askWithDuplicate`). */
  duplicate: boolean
}

/** What the fold that waits for a summary shares with the work that asks for it. */
interface SummaryCall {
  /** False once the fold has stopped waiting. */
  live: boolean
  readonly fold?: string
  /** The requests in flight. A fold that stops waiting takes them all, so their late ends are not reported twice;
   * a request that loses a race stays here until it ends, so its real usage is still recorded. */
  open?: Set<SummaryAttempt>
  /** Set once the fold has asked its one duplicate (`askWithDuplicate`). No other duplicate is asked. */
  duplicated?: boolean
  /** Set when a request's answer with text was used. Nothing more is asked for the fold. */
  answered?: boolean
  /** Gives back what the running call holds. Called when the fold stops waiting for it. */
  release?: () => void
  /** Told once about every request that ended while the fold waited for it. */
  readonly settled?: (attempt: SummaryAttempt, result: { answer: unknown } | { error: unknown }) => void
}

/** One summary call on the session route while it runs. The generate hook finds it by session
 * and mark, writes its messages and its output limit, and marks it shaped. */
interface ArmedSummary {
  /** Names the one request that may leave now. Undefined between requests. */
  mark: string | undefined
  /** The projection a handoff's summary call carries before the prompt. Undefined: the request
   * carries the prompt alone, which already quotes every row the fold covers. */
  readonly target: ReadonlyArray<ProjectionEntry> | undefined
  /** The rows the projection was planned over, as `rowsAnchor` names them. */
  readonly rows: readonly string[]
  /** The request carries exactly the rows of the planned dispatch: always without holds, and for a plan
   * over the view last sent. */
  readonly exact: boolean
  /** The prompt the request sends in place of the full one, when the view above shows every covered
   * row. Undefined: the full prompt. */
  readonly inView: string | undefined
  readonly allowance: number | undefined
  readonly catalog: number
  /** The request this call is making now. */
  attempt: SummaryAttempt | undefined
  shaped: boolean
  /** Looks for a tool call in the answer to that request. */
  watch: ToolCallWatch | undefined
  /** The fold stopped waiting for this call. */
  released: boolean
  /** The fold fell back to the stateless call while this request was the one asked. */
  fellBack: boolean
  /** The duplicate request of the same fold on this route, when one was asked. It has its own mark and
   * its own watch; the generate hook finds it by its mark. */
  second?: ArmedSummary
}

/** The session route for summary calls. OpenCode's stateless `generate.text` takes a prompt and a
 * model and nothing else. `session.generate` sends the session's own system prompt and tools and
 * runs the generate hook, which is the one place an output limit can be set. */
export interface SummaryRoute {
  readonly armed: Map<string, ArmedSummary>
  /** Bounded: see `noteSummaryRoom`. */
  readonly rooms: Map<string, SummaryRoom>
  /** Models whose responses the host does not show, by `modelKey`. Whether one of their answers came
   * with a tool call cannot be known, so their summaries go to the stateless call, which has no tools. */
  readonly unwatched: Set<string>
  /** When each unwatched model may be tried on the session route again, by `modelKey`. One missed
   * response is evidence about that moment, not a permanent verdict on the model: without an
   * expiry a single dropped `http.response` would route the model stateless for the life of the
   * process. Lazily created; an entry with no expiry here (a caller that added to `unwatched`
   * directly) never expires, as before. */
  unwatchedExpiry?: Map<string, number>
}

/** How long one unwatched response keeps its model on the stateless route before the session
 * route is tried again — long enough not to flap inside one failure storm, short enough that a
 * single miss does not decide the process lifetime. */
const UNWATCHED_TTL_MS = 10 * 60_000

/** Whether `key` is unwatched right now, expiring entries whose time has come. */
function unwatchedNow(route: SummaryRoute | undefined, key: string): boolean {
  if (route?.unwatched.has(key) !== true) return false
  const until = route.unwatchedExpiry?.get(key)
  if (until !== undefined && Date.now() >= until) {
    route.unwatched.delete(key)
    route.unwatchedExpiry?.delete(key)
    return false
  }
  return true
}

/** Sessions the summary route remembers a window for. */
const SUMMARY_ROOMS_MAX = 256

function noteSummaryRoom(deps: ContextDeps, sessionID: string, room: SummaryRoom): void {
  const route = deps.summaryRoute
  if (route === undefined) return
  route.rooms.delete(sessionID)
  route.rooms.set(sessionID, room)
  for (const oldest of route.rooms.keys()) {
    if (route.rooms.size <= SUMMARY_ROOMS_MAX) break
    route.rooms.delete(oldest)
  }
}

/** The tokens the window has left for an answer beside this request. Undefined when no turn of the
 * session has been measured, or the request cannot be measured. */
function summaryRoomLeft(deps: ContextDeps, sessionID: string, messages: ReadonlyArray<Message>, event: any): number | undefined {
  const room = deps.summaryRoute?.rooms.get(sessionID)
  if (room === undefined) return undefined
  try {
    const { kind, framingBytes, calibration } = room
    const counted = countRequestWithBody(messages, { kind, framingBytes, ratio: calibration.ratio }, JSON.stringify(messages), undefined)
    return room.limit - room.margin - counted.est - estimateChars(overheadOf(event).chars, calibration.ratio)
  } catch {
    return undefined
  }
}

/** Appended to every summary prompt, so the first attempt and the retry ask the same thing. */
const NO_TOOLS_LINE = "\nDo not use any tools; only the summary text is wanted."

/** A summary prompt with the no-tools line on its end, once. A text that already ends with it is
 * left as it is, so the retry, which passes the line itself, does not carry it twice. */
function withNoTools(text: string): string {
  return text.endsWith(NO_TOOLS_LINE) ? text : text + NO_TOOLS_LINE
}

/** A summary call that shows reasoning and no answer text is given up after this share of
 * `summariser_timeout_ms`, on the first attempt only. Good summaries end in 3 to 15 seconds, while a
 * call whose model spends its output on reasoning comes back empty only after 42 to 78 seconds, which
 * leaves the retry little time. That is 20 seconds at the shipped 120 second bound. */
const SILENT_REASONING_DIVISOR = 6

function digestOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value ?? null) ?? "").digest("hex").slice(0, 16)
}

/** Each row's id with a digest of its content. */
function rowsAnchor(messages: ReadonlyArray<Message>): string[] {
  return messages.map((message) => `${message.id ?? ""}#${digestOf(message)}`)
}

/** The anchor a dispatch is built over: its rows with their content, so
 * an edited row ends a hold, plus the model, agent, system and tool digests. */
function anchorOf(messages: ReadonlyArray<Message>, event: any, key: string): Anchor {
  return {
    rowIds: rowsAnchor(messages),
    model: key,
    agent: String(event?.agent ?? ""),
    systemDigest: digestOf(event?.system),
    toolsDigest: digestOf(event?.tools),
  }
}

/** Records what a dispatch sent, or clears the record when the exit built its array in a way no
 * (rows, entries) pair states. Only the view the conversation holds is recorded. */
function noteSent(
  deps: ContextDeps,
  sessionID: string,
  view: { entries: ReadonlyArray<ProjectionEntry>; messages: ReadonlyArray<Message> } | undefined,
  event: any,
  key: string,
  fits: (array: ReadonlyArray<Message>) => boolean,
): void {
  const state = handoffOf(deps)
  if (state === undefined) return
  // The machine owns the session's records: one it does not know would never be forgotten.
  state.machine.observe(sessionID)
  if (view === undefined) {
    state.sent.delete(sessionID)
    return
  }
  state.sent.set(sessionID, { anchor: anchorOf(view.messages, event, key), entries: [...view.entries], messages: view.messages, fits })
}

function handoffOf(deps: ContextDeps): HandoffState | undefined {
  return deps.handoffState
}

/** Whether the host lets a summary call go through the session. */
function sessionRoute(deps: ContextDeps): boolean {
  return deps.summaryRoute !== undefined && typeof (deps.ctx as any)?.session?.generate === "function"
}

/** Whether a session's summary call may carry the handoff's new view: its requests have passed
 * `http.request`, so its provider can have the view in its cache. */
function handoffRoute(deps: ContextDeps, sessionID: string): boolean {
  const state = handoffOf(deps)
  if (state === undefined || !state.routes.has(sessionID)) return false
  return sessionRoute(deps)
}

/** The summary answer's text, trimmed; a non-string or missing text is empty. */
function answerTextOf(answer: unknown): string {
  return typeof (answer as any)?.text === "string" ? (answer as any).text.trim() : ""
}

/** Every prompt this plugin gives to `session.generate` ends with a mark. The hook takes the mark
 * off again, so no provider sees it. A request that still carries the mark of a call nobody waits
 * for is recognised however late the host builds it, and nothing has to be remembered about it. */
const MARK = /\n\[folder-oc2 summary request ([0-9a-f-]{36})\]$/

/** The mark of a summary prompt and the message without it. Undefined: not this plugin's request. */
function unmarked(message: Message | undefined): { mark: string; prompt: Message } | undefined {
  if (message?.role !== "user") return undefined
  const content: unknown = message.content
  if (typeof content === "string") {
    const mark = MARK.exec(content)?.[1]
    return mark === undefined ? undefined : { mark, prompt: { ...message, content: content.replace(MARK, "") } as unknown as Message }
  }
  if (!Array.isArray(content)) return undefined
  for (const [at, part] of content.entries()) {
    const mark = typeof part?.text === "string" ? MARK.exec(part.text)?.[1] : undefined
    if (mark === undefined) continue
    return { mark, prompt: { ...message, content: content.with(at, { ...part, text: part.text.replace(MARK, "") }) } as Message }
  }
  return undefined
}

/** The output limit a summary request carries: the daemon's allowance, never above the model's
 * catalogue limit when the catalogue states one. Undefined when the daemon named no allowance. */
export function outputAllowanceOf(allowance: number | undefined, catalog: number): number | undefined {
  if (allowance === undefined || !Number.isFinite(allowance) || allowance < 1) return undefined
  const whole = Math.floor(allowance)
  return catalog > 0 ? Math.min(whole, catalog) : whole
}

/** The cached prompt tokens `session.generate` reports for its own request, or 0. */
function cachedTokensOf(answer: unknown): number {
  const read = Number((answer as any)?.tokens?.cache?.read)
  return Number.isFinite(read) && read > 0 ? read : 0
}

/** Input/prompt tokens consumed by a prime request, falling back to an estimate of the
 * boundary/target projection when the host answer omits usage counts. */
function primeTokensOf(answer: unknown, ticket: Ticket, sentPrimed: boolean): number {
  const input = Number((answer as any)?.tokens?.input ?? (answer as any)?.tokens?.prompt)
  if (Number.isFinite(input) && input > 0) return Math.floor(input)
  if (!sentPrimed) return 0
  const region =
    ticket.boundary !== undefined && ticket.boundary.boundaryEntries.length > 0
      ? ticket.boundary.boundaryEntries
      : ticket.target
  return Math.ceil(JSON.stringify(region).length / 4)
}

/** The in-view prompt of a fold and the sources it names, which a view must show in full. */
interface SummaryView {
  readonly prompt: string
  readonly sources: ReadonlyArray<string>
}

/** Whether a view shows every covered source: a row as a message entry with its id, a rollup's child
 * `b<n>` as a summary entry with its block. A row that only a marker, a section or another summary
 * states is not shown, so the full prompt has to quote it. No sources means nothing is shown. */
function viewShows(view: ReadonlyArray<ProjectionEntry>, sources: ReadonlyArray<string>): boolean {
  if (sources.length === 0) return false
  const rows = new Set<string>()
  const blocks = new Set<number>()
  for (const entry of view) {
    if (entry.kind === "message") rows.add(entry.id)
    else if (entry.kind === "summary") blocks.add(entry.block)
  }
  return sources.every((source) => {
    const block = /^b(\d+)$/.exec(source)
    return block !== null ? blocks.has(Number(block[1])) : rows.has(source)
  })
}

/** A view up to the end of the rows a fold covers: the entries to the last covered one, and the host rows
 * to the last result of that row. Undefined when the covered sources are not all rows, as in a rollup, or
 * when a later entry stands for one of the rows kept: the start would then not say what the view said. */
function throughCovered(
  entries: ReadonlyArray<ProjectionEntry>,
  shownBy: ReadonlyArray<ProjectionEntry>,
  messages: ReadonlyArray<Message>,
  sources: ReadonlyArray<string>,
): { entries: ProjectionEntry[]; messages: ReadonlyArray<Message> } | undefined {
  const covered = new Set(sources)
  const at = messages.findLastIndex((message) => message.id !== undefined && covered.has(message.id))
  if (at < 0 || !sources.every((source) => messages.some((message) => message.id === source))) return undefined
  let end = at + 1
  while (end < messages.length && messages[end]?.id === undefined) end++
  const kept = messages.slice(0, end)
  // The host's own array was sent: its start needs no entries.
  if (entries.length === 0) return { entries: [], messages: kept }
  const last = shownBy.findLastIndex((entry) => entry.kind === "message" && covered.has(entry.id))
  const keptIds = new Set(kept.flatMap((message) => (message.id === undefined ? [] : [message.id])))
  const names = (entry: any): string[] => [...(typeof entry.id === "string" ? [entry.id] : []), ...(entry.covers ?? [])]
  if (entries.slice(0, last + 1).some((entry) => names(entry).some((id) => !keptIds.has(id)))) return undefined
  if (entries.slice(last + 1).some((entry) => names(entry).some((id) => keptIds.has(id)))) return undefined
  return { entries: entries.slice(0, last + 1), messages: kept }
}

/** The projection a session-route summary call carries, and the ticket of the prime it
 * starts when a hold stands. `undefined` when no projection can be shaped over the host
 * rows last dispatched and passes the size gate with the prompt: the call then carries the prompt
 * alone, and never the raw transcript. */
function sessionPlan(
  deps: ContextDeps,
  sessionID: string,
  prompt: string,
  view?: SummaryView,
  useSent = false,
): { target: ReadonlyArray<ProjectionEntry>; rows: readonly string[]; ticket: Ticket | undefined; inView: string | undefined; exact: boolean } | undefined {
  const state = handoffOf(deps)
  // The candidate of this turn, or with `useSent`, the view the provider last received.
  const last = useSent ? state?.sent.get(sessionID) : state?.last.get(sessionID)
  if (state === undefined || last === undefined) return undefined
  // A held copy counts only while the machine's latest ticket for the session is its ticket.
  const held = state.held.get(sessionID)
  const current = held !== undefined && state.machine.current(sessionID) === held.ticket ? held : undefined
  const target = current !== undefined ? current.ticket.target : last.entries
  // A hold waits for a summary request that carries its new view. When this one cannot, the hold
  // ends here and the conversation switches on its next request.
  const cannotCarry = (): undefined => {
    if (current !== undefined && state.machine.primeStarted(sessionID, current.ticket).ok) settlePrime(deps, sessionID, current.ticket, false)
    return undefined
  }
  if (current !== undefined && !extendsRows(current.ticket.rows, last.anchor.rowIds)) return cannotCarry()
  const entries = target.length === 0 ? [] : extendProjection(target, last.messages)
  if (entries === undefined) return cannotCarry()
  const shaped = applyProjection(last.messages as Message[], entries)
  if (target.length > 0 && shaped === (last.messages as unknown)) return cannotCarry()
  // An empty view sends the host's rows, which show every row they hold.
  const shownBy = target.length === 0 ? last.messages.flatMap((message) => (message.id === undefined ? [] : [{ kind: "message", id: message.id } as ProjectionEntry])) : entries
  const inView = view !== undefined && viewShows(shownBy, view.sources) ? withNoTools(view.prompt) : undefined
  const promptRow: Message = { id: "prompt", role: "user", content: [{ type: "text", text: inView ?? withNoTools(prompt) }] }
  // A candidate that does not fit is replaced by the view last sent, when no hold stands: that view is
  // what the provider holds, and a request over it is the one that can reuse the cache.
  if (!last.fits([...shaped, promptRow])) {
    if (current !== undefined) return cannotCarry()
    if (!useSent) return sessionPlan(deps, sessionID, prompt, view, true)
    // The view alone nearly fills the window. Its start, to the end of the covered rows, is all the
    // summary needs, and it is a prefix of what was sent.
    const start = inView === undefined || view === undefined ? undefined : throughCovered(entries, shownBy, last.messages, view.sources)
    if (start === undefined) return undefined
    const cut = start.entries.length === 0 ? start.messages : applyProjection(start.messages as Message[], start.entries)
    if (start.entries.length > 0 && cut === (start.messages as unknown)) return undefined
    if (!last.fits([...cut, promptRow])) return undefined
    return { target: start.entries, rows: last.anchor.rowIds.slice(0, start.messages.length), ticket: undefined, inView, exact: true }
  }
  // A prime starts only when a hold stands and the machine accepts its ticket.
  const ticket = current !== undefined && state.machine.primeStarted(sessionID, current.ticket).ok ? current.ticket : undefined
  // Without holds the request carries the dispatched rows alone. The turn may still be answering, and its
  // unfinished answer, or a tool call without its result, must not go into a request of its own.
  return { target, rows: last.anchor.rowIds, ticket, inView, exact: useSent || !state.holds }
}

type SessionPlan = NonNullable<ReturnType<typeof sessionPlan>>

/** The plan a background fold's summary uses without waiting for its turn: the view the provider last
 * received holds every covered row and the summary fits over it, on the model that view was sent with.
 * `undefined` when the fold must wait. Only the handoff "view" plans it, since "on" keeps its hold. */
function earlyPlanOf(deps: ContextDeps, sessionID: string, fold: NonNullable<SyncReply["fold"]>, model: unknown): SessionPlan | undefined {
  const state = handoffOf(deps)
  if (state === undefined || state.holds || !handoffRoute(deps, sessionID)) return undefined
  const sent = state.sent.get(sessionID)
  if (sent === undefined || sent.anchor.model !== modelKey(model)) return undefined
  const prompt = typeof fold.prompt === "string" ? fold.prompt.trim() : ""
  const plan = sessionPlan(deps, sessionID, prompt, inViewOf(deps, fold, prompt), true)
  return plan?.inView === undefined ? undefined : plan
}

/** Whether a summary call may be made for this fold now: the turn still waits for it,
 * the plugin is not stopping, no answer of this fold has been used yet, and no other fold has taken
 * the session's generation slot.
 *
 * Checked immediately before every call that follows a wait, on both routes: the first one, the
 * no-text retry and the fallback to the stateless route. A call made after the turn stopped
 * waiting, or beside a newer fold's call, is a paid request nobody is owed. A fold that has not
 * registered a generation yet owns nothing, so only the other conditions apply to it. */
function mayAskSummary(deps: ContextDeps, sessionID: string, wanted: SummaryCall): boolean {
  if (!wanted.live || wanted.answered === true || deps.detached?.stopped === true) return false
  const owner = generations.get(sessionID)
  return owner === undefined || owner.fold === wanted.fold
}

/** Make one request and report how it ended, unless the fold stopped waiting for it first. */
async function attemptSummary(
  wanted: SummaryCall,
  model: unknown,
  send: (attempt: SummaryAttempt) => unknown,
  duplicate = false,
): Promise<unknown> {
  const attempt: SummaryAttempt = { started: Date.now(), model, limit: null, withheld: false, duplicate }
  wanted.open ??= new Set()
  wanted.open.add(attempt)
  const report = (result: { answer: unknown } | { error: unknown }) => {
    if (wanted.open?.delete(attempt) !== true) return
    if (!attempt.withheld) wanted.settled?.(attempt, result)
  }
  let answer: unknown
  try {
    answer = await send(attempt)
  } catch (error) {
    report({ error })
    throw error
  }
  report({ answer })
  return answer
}

/** Marks a session call that was given up on, so the race can tell it from an answer. */
const GAVE_UP = Symbol("gave up")

/** One summary request through the session, and the stateless call when it fails while the fold
 * still waits. An answer that came with a tool call has no text here: the model went on to work
 * instead of answering, so what it wrote is not the summary, and it is asked again as for any
 * empty answer. */
async function askSession(
  deps: ContextDeps,
  route: SummaryRoute,
  sessionID: string,
  text: string,
  summaryModel: unknown,
  sessionModel: unknown,
  armed: ArmedSummary,
  onFallback: () => void,
  wanted: SummaryCall,
  abandonAfterMs?: number,
  duplicate = false,
): Promise<unknown> {
  try {
    // The session serves its own model at its own variant. The host's model hook could change that,
    // but it does not say which request it is asked about, so another request could be changed.
    const answer = await attemptSummary(wanted, sessionModel, async (attempt) => {
      attempt.withheld = true
      const watch = await watchToolCalls(deps.ctx, sessionID, abandonAfterMs)
      armed.watch = watch
      try {
        if (!mayAskSummary(deps, sessionID, wanted)) throw new Error("the fold stopped waiting before its summary was asked for")
        attempt.withheld = false
        armed.attempt = attempt
        armed.mark = randomUUID()
        const generated: Promise<any> = Promise.resolve((deps.ctx as any).session.generate({ sessionID, prompt: `${text}\n[folder-oc2 summary request ${armed.mark}]` }))
        // A call given up on settles later. Its rejection is nobody's to report.
        generated.catch(() => undefined)
        const given: any = await Promise.race([generated, watch.whenAbandoned.then(() => GAVE_UP)])
        if (given === GAVE_UP) {
          log(`fold summary: reasoning with no answer text after ${Date.now() - attempt.started} ms; the call is given up and asked again at once`)
          return { text: "" }
        }
        return watch.called ? { ...given, text: "" } : given
      } finally {
        await watch.stop()
      }
    }, duplicate)
    if (armed.watch?.seen !== true) {
      if (armed.released !== true) {
        const key = modelKey(sessionModel)
        route.unwatched.add(key)
        ;(route.unwatchedExpiry ??= new Map()).set(key, Date.now() + UNWATCHED_TTL_MS)
      }
      throw new Error("the host did not show the response, so a tool call in it would go unseen")
    }
    return answer
  } catch (error) {
    armed.mark = undefined
    if (!mayAskSummary(deps, sessionID, wanted)) throw error
    // Another request of this fold is still in flight and may answer: this one does not start the stateless route.
    if ((wanted.open?.size ?? 0) > 0) throw error
    onFallback()
    log("the session route failed; the summary call goes to the stateless route")
    return await attemptSummary(wanted, summaryModel, () => generateText(deps.ctx, text, summaryModel), duplicate)
  }
}

/** The second request's own entry on the session route: the plan of `armed`, with nothing of its request yet. */
function twinOf(armed: ArmedSummary): ArmedSummary {
  return {
    mark: undefined,
    target: armed.target,
    rows: armed.rows,
    exact: armed.exact,
    inView: armed.inView,
    allowance: armed.allowance,
    catalog: armed.catalog,
    attempt: undefined,
    shaped: false,
    watch: undefined,
    released: false,
    fellBack: false,
  }
}

/** One ask of a summary call, with at most one duplicate per fold. The first request is made at once.
 * When it has not settled by the wait limit, and the fold still waits, a second request is made beside it.
 * The first answer with text wins, and `won` is told which request it was. An answer without text, or an
 * error, waits for the other request. When neither answers with text, the first answer is returned, else
 * the second's, else the first's error. With the limit off, or after the fold's duplicate, only the first. */
async function askWithDuplicate(
  deps: ContextDeps,
  sessionID: string,
  wanted: SummaryCall,
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
  won: (duplicate: boolean) => void,
): Promise<unknown> {
  const limitMs = deps.waitLimitMs ?? 0
  const win = (answer: unknown, duplicate: boolean): unknown => {
    wanted.answered = true
    won(duplicate)
    return answer
  }
  if (limitMs <= 0 || wanted.duplicated === true) {
    const answer = await first()
    return answerTextOf(answer).length > 0 ? win(answer, false) : answer
  }
  type Ended = { ok: true; answer: unknown } | { ok: false; error: unknown }
  const settle = (work: Promise<unknown>): Promise<Ended> =>
    work.then(
      (answer): Ended => ({ ok: true, answer }),
      (error): Ended => ({ ok: false, error }),
    )
  const firstEnded = settle(first())
  const alarm = alarmOf(deps, limitMs)
  // `undefined` means the limit passed before the first request settled.
  const early = await Promise.race([firstEnded, alarm.due.then(() => undefined)])
  if (early !== undefined) {
    alarm.cancel()
    if (!early.ok) throw early.error
    return answerTextOf(early.answer).length > 0 ? win(early.answer, false) : early.answer
  }
  if (!mayAskSummary(deps, sessionID, wanted)) {
    const late = await firstEnded
    if (!late.ok) throw late.error
    return answerTextOf(late.answer).length > 0 ? win(late.answer, false) : late.answer
  }
  wanted.duplicated = true
  deps.events?.append("summary_duplicate", sessionID, { fold: wanted.fold ?? null, after_ms: limitMs })
  const secondEnded = settle(second())
  const ended: Array<{ outcome: Ended; duplicate: boolean }> = []
  await new Promise<void>((resolve) => {
    const note = (outcome: Ended, duplicate: boolean) => {
      ended.push({ outcome, duplicate })
      if ((outcome.ok && answerTextOf(outcome.answer).length > 0) || ended.length === 2) resolve()
    }
    void firstEnded.then((outcome) => note(outcome, false))
    void secondEnded.then((outcome) => note(outcome, true))
  })
  const withText = ended.find((item) => item.outcome.ok && answerTextOf(item.outcome.answer).length > 0)
  if (withText !== undefined && withText.outcome.ok) return win(withText.outcome.answer, withText.duplicate)
  // Neither answered with text, so both have settled.
  const [firstResult, secondResult] = [await firstEnded, await secondEnded]
  if (firstResult.ok) return firstResult.answer
  if (secondResult.ok) return secondResult.answer
  throw firstResult.error
}

/** The summary work for one fold: the first attempt, and at most one retry when the answer had no
 * text. Every attempt carries the no-tools line. The retry carries the same projection, because
 * it is the same call on the same route. A prime is settled when the work settles, and it
 * counts as primed only when the hook wrote the projection and no fallback answered.
 *
 * `summary` is the model to write with, or the lookup that chooses it. The lookup runs here so
 * that the fold's timeout and its generation slot cover it. */
export async function summaryWork(
  deps: ContextDeps,
  sessionID: string,
  prompt: string,
  summary: unknown,
  sessionModel: unknown,
  wanted: SummaryCall,
  allowance?: number,
  view?: SummaryView,
  planned?: SessionPlan,
): Promise<unknown> {
  // Every wait comes before the plan and the first call, on both routes: a plan can reserve a prime,
  // and a call started after the fold stopped waiting is a paid request nobody is owed.
  const summaryModel = typeof summary === "function" ? await summary() : summary
  const own = sessionRoute(deps) && modelKey(summaryModel) === modelKey(sessionModel) && !unwatchedNow(deps.summaryRoute, modelKey(sessionModel))
  const catalog = own ? await catalogOutputOf(deps, sessionModel) : 0
  if (!mayAskSummary(deps, sessionID, wanted)) throw new Error("the fold stopped waiting before its summary was asked for")
  const route = deps.summaryRoute
  // The session route serves the session's own model. A summary model that is another one is a choice
  // that route would replace silently, so its call stays on the stateless one.
  if (route === undefined || !own) {
    const ask = (text: string) =>
      askWithDuplicate(
        deps,
        sessionID,
        wanted,
        () => attemptSummary(wanted, summaryModel, () => generateText(deps.ctx, withNoTools(text), summaryModel)),
        () => attemptSummary(wanted, summaryModel, () => generateText(deps.ctx, withNoTools(text), summaryModel), true),
        () => undefined,
      )
    let answer = await ask(prompt)
    if (answerTextOf(answer).length === 0 && mayAskSummary(deps, sessionID, wanted)) {
      answer = await ask(prompt + NO_TOOLS_LINE)
    }
    return answer
  }
  // A plan made when the fold started is used as made: the view sent since then may be the new turn's.
  const plan = planned ?? (handoffRoute(deps, sessionID) ? sessionPlan(deps, sessionID, prompt, view) : undefined)
  const armed: ArmedSummary = { mark: undefined, target: plan?.target, rows: plan?.rows ?? [], exact: plan?.exact === true, inView: plan?.inView, allowance, catalog, attempt: undefined, shaped: false, watch: undefined, released: false, fellBack: false, second: undefined }
  // The request whose answer is used: the one that answered, or the first one when none did.
  let winner: ArmedSummary = armed
  const won = (duplicate: boolean) => {
    winner = duplicate && armed.second !== undefined ? armed.second : armed
    // The other request is released at once: its call is not wanted, and it must leave no hook behind.
    const loser = winner === armed ? armed.second : armed
    if (loser !== undefined) releaseEntry(loser)
  }
  const releaseEntry = (entry: ArmedSummary) => {
    entry.released = true
    entry.mark = undefined
    void entry.watch?.stop().catch(() => undefined)
  }
  // Only the first attempt is given up on early: the retry gets the rest of the bound.
  let asks = 0
  const bound = Number(deps.settings?.summariser_timeout_ms)
  const ask = (text: string) => {
    const abandonAfterMs = asks++ === 0 && Number.isFinite(bound) && bound > 0 ? Math.floor(bound / SILENT_REASONING_DIVISOR) : undefined
    const cleaned = withNoTools(text)
    if (!unwatchedNow(route, modelKey(sessionModel))) {
      return askWithDuplicate(
        deps,
        sessionID,
        wanted,
        () => askSession(deps, route, sessionID, cleaned, summaryModel, sessionModel, armed, () => { armed.fellBack = true }, wanted, abandonAfterMs),
        () => {
          const twin = twinOf(armed)
          armed.second = twin
          return askSession(deps, route, sessionID, cleaned, summaryModel, sessionModel, twin, () => { twin.fellBack = true }, wanted, undefined, true)
        },
        won,
      )
    }
    // The first attempt found that out: another session request would be paid for and not used.
    return askWithDuplicate(
      deps,
      sessionID,
      wanted,
      () => {
        armed.fellBack = true
        return attemptSummary(wanted, summaryModel, () => generateText(deps.ctx, cleaned, summaryModel))
      },
      () => attemptSummary(wanted, summaryModel, () => generateText(deps.ctx, cleaned, summaryModel), true),
      won,
    )
  }
  route.armed.set(sessionID, armed)
  wanted.release = () => {
    // A call that never ends would hold its prompt and projection for the life of the process, and
    // keep a hold waiting for a prime that nobody counts on any more.
    if (route.armed.get(sessionID) === armed) route.armed.delete(sessionID)
    releaseEntry(armed)
    if (armed.second !== undefined) releaseEntry(armed.second)
    if (plan?.ticket !== undefined) settlePrime(deps, sessionID, plan.ticket, false)
  }
  try {
    let answer = await ask(prompt)
    // Exactly one more attempt, with the no-tools line, on the same route and projection.
    if (answerTextOf(answer).length === 0 && mayAskSummary(deps, sessionID, wanted)) {
      answer = await ask(prompt + NO_TOOLS_LINE)
    }
    if (plan?.ticket !== undefined) {
      const sentPrimed = winner.shaped && !winner.fellBack
      const ok = answerTextOf(answer).length > 0 && sentPrimed
      settlePrime(deps, sessionID, plan.ticket, ok, cachedTokensOf(answer), primeTokensOf(answer, plan.ticket, sentPrimed))
    }
    return answer
  } catch (error) {
    if (plan?.ticket !== undefined) settlePrime(deps, sessionID, plan.ticket, false)
    throw error
  } finally {
    if (route.armed.get(sessionID) === armed) route.armed.delete(sessionID)
  }
}

/** The in-view prompt and its sources for a fold, when the handoff is on and the daemon sent one. */
function inViewOf(deps: ContextDeps, fold: NonNullable<SyncReply["fold"]>, prompt: string): SummaryView | undefined {
  const inView = typeof fold.prompt_in_view === "string" ? fold.prompt_in_view.trim() : ""
  if (deps.handoffState === undefined || inView.length === 0 || inView === prompt) return undefined
  return { prompt: inView, sources: fold.sources ?? [] }
}

/** Report the end of a hold: one `handoff` line, with the held requests and the cached
 * tokens. Counts and reasons only. */
function reportHandoff(
  deps: ContextDeps,
  sessionID: string,
  reason: string,
  before: { held: number; primed: boolean; cachedTokens: number; extra?: Record<string, unknown> },
): void {
  deps.events?.append("handoff", sessionID, {
    ...(before.extra ?? {}),
    reason,
    held: before.held,
    primed: before.primed,
    cached_tokens: before.cachedTokens,
  })
}

/** Settle a prime. `ok` is what was passed to the machine: true only for a prime whose
 * request carried the new projection and answered with text. A successful prime makes the
 * primed projection the one this session last sent, so the next hold begins from it. */
function settlePrime(
  deps: ContextDeps,
  sessionID: string,
  ticket: Ticket,
  ok: boolean,
  cachedTokens = 0,
  primeTokens = 0,
): void {
  const state = handoffOf(deps)
  if (state === undefined) return
  const before = state.machine.stats(sessionID)
  const result = state.machine.primeSettled(sessionID, ticket, { ok, cachedTokens, primeTokens })
  if (!result.ok) return
  state.held.delete(sessionID)
  if (ok) {
    // The machine still holds the ended hold until the next call drops it; a commit before then drops it too.
    state.primedEnded.add(sessionID)
    const last = state.last.get(sessionID)
    // Rows that no longer continue the ones the target was set over cannot be shown through it.
    if (last !== undefined && extendsRows(ticket.rows, last.anchor.rowIds)) last.entries = [...ticket.target]
  }
  const after = state.machine.stats(sessionID)
  reportHandoff(deps, sessionID, ok ? "primed" : "prime-failed", {
    held: before.held,
    primed: ok,
    cachedTokens,
    extra: {
      kind: "prime_settled",
      ok,
      cachedTokens,
      primeTokens,
      stablePrefixCount: ticket.boundary?.stablePrefixCount ?? 0,
      boundaryEntries: ticket.boundary?.boundaryEntries.length ?? ticket.target.length,
      fullPrefixPreserved: ticket.boundary?.fullPrefixPreserved ?? false,
      primeTraffic: after.primeTraffic,
    },
  })
}

/** Begin a hold after a detached commit. The old projection is what this session last
 * sent; the new one is the commit's projection. A hold that a prime already ended is dropped
 * first, so this commit can hold on top of the primed projection. With no route, no dispatch
 * to hold, or a refusal, nothing is held and the next request switches at once. */
function beginHandoff(deps: ContextDeps, sessionID: string, carried: ReadonlyArray<ProjectionEntry>): void {
  const state = handoffOf(deps)
  // With "view" no hold begins: the conversation switches on its next request.
  if (state === undefined || !state.holds || carried.length === 0 || !handoffRoute(deps, sessionID)) return
  const last = state.last.get(sessionID)
  if (last === undefined) return
  const facts = { ...last.anchor, forked: false, oldFits: true }
  if (state.primedEnded.has(sessionID)) {
    // An ended hold is dropped by `project` without a request counted against it.
    state.machine.project(sessionID, facts)
    state.primedEnded.delete(sessionID)
  }
  const held = state.held.get(sessionID)
  const oldEntries = held?.old ?? last.entries
  const begun = state.machine.begin(sessionID, { anchor: last.anchor, oldEntries, newEntries: [...carried], facts })
  if (!begun.ok) return
  // A second commit during a hold retargets it: the old projection stays the one the hold began on.
  state.held.set(sessionID, { old: oldEntries, ticket: begun.ticket })
}

/** An older projection with the rows the host appended since, or undefined when it cannot
 * be extended honestly. The entries name the rows that existed when they were made, so a
 * row that arrived later is in none of them: sent as it is, the old view would drop the
 * newest user message. Every row after the last one the entries name is added verbatim. A row
 * before it that no entry names came in between, and would be left out without a word. */
export function extendProjection(
  entries: ReadonlyArray<ProjectionEntry>,
  messages: ReadonlyArray<Message>,
): ProjectionEntry[] | undefined {
  const named = new Set<string>()
  for (const entry of entries as ReadonlyArray<any>) {
    if (typeof entry.id === "string") named.add(entry.id)
    for (const id of entry.covers ?? []) named.add(id)
  }
  let last = messages.length - 1
  while (last >= 0 && !(messages[last]?.id !== undefined && named.has(messages[last]!.id!))) last--
  if (last < 0) return undefined
  if (messages.slice(0, last).some(({ id }) => id !== undefined && id !== "" && !named.has(id))) return undefined
  const appended: ProjectionEntry[] = []
  for (const message of messages.slice(last + 1)) {
    // A row without an id (a tool result of OpenCode 2.5.1) is named by no entry. `applyProjection` places
    // such rows itself, so it is left out here rather than making the whole projection undefined.
    if (message.id === undefined) continue
    appended.push({ kind: "message", id: message.id } as ProjectionEntry)
  }
  return [...entries, ...appended]
}

/** The dispatch decision for one foreground request under the handoff. Returns the array
 * to send. Records what was dispatched, so the next commit and the next summary call know
 * which projection the provider has seen. */
function handoffDispatch(
  deps: ContextDeps,
  sessionID: string,
  input: {
    messages: ReadonlyArray<Message>
    entries: ProjectionEntry[]
    final: ReadonlyArray<Message>
    key: string
    event: any
    fits: (array: ReadonlyArray<Message>) => boolean
  },
): ReadonlyArray<Message> {
  const state = handoffOf(deps)
  if (state === undefined) return input.final
  const anchor = anchorOf(input.messages, input.event, input.key)
  const held = state.held.get(sessionID)
  let final: ReadonlyArray<Message> = input.final
  let shown: ProjectionEntry[] = input.final === (input.messages as unknown) ? [] : input.entries
  let oldFits = false
  let oldArray: Message[] | undefined
  let old: ProjectionEntry[] | undefined
  if (held !== undefined) {
    old = held.old.length === 0 ? [] : extendProjection(held.old, input.messages)
    if (old !== undefined) {
      oldArray = old.length === 0 ? (input.messages as Message[]) : applyProjection(input.messages, old)
      oldFits = (old.length === 0 || oldArray !== (input.messages as unknown)) && input.fits(oldArray)
    }
  }
  const before = state.machine.stats(sessionID)
  const decision = state.machine.project(sessionID, { ...anchor, forked: input.event?.forked === true, oldFits })
  if (decision.use === "old" && old !== undefined && oldArray !== undefined) {
    final = oldArray
    shown = old
  }
  if (decision.use === "new" && before.state !== "idle") {
    // The hold ended on this request: its one line, then no hold.
    reportHandoff(deps, sessionID, decision.reason, { held: before.held, primed: before.primed, cachedTokens: before.cachedTokens })
    state.held.delete(sessionID)
  }
  state.primedEnded.delete(sessionID)
  state.last.set(sessionID, { anchor, entries: [...shown], messages: input.messages, fits: input.fits })
  return final
}

/** The hooks that shape a summary call on the session route. They touch a request only when it is
 * the call this plugin has armed for that session, and leave every other request alone. */
export async function wireSummaryRoute(deps: ContextDeps, ctx: any): Promise<void> {
  const route: SummaryRoute = { armed: new Map(), rooms: new Map(), unwatched: new Set() }
  try {
    await ctx.session.hook("generate", (event: any) => {
      const sessionID = String(event?.sessionID ?? "")
      if (!Array.isArray(event?.messages) || event.messages.length === 0) return
      const messages = event.messages as Message[]
      const found = unmarked(messages[messages.length - 1])
      if (found === undefined) return
      // The session's own request, or its duplicate on the same route, whichever carries this mark.
      const session = route.armed.get(sessionID)
      const armed = session !== undefined && session.mark === found.mark
        ? session
        : session?.second !== undefined && session.second.mark === found.mark ? session.second : undefined
      // Sent as it is, the request would carry the whole conversation.
      if (armed === undefined) throw new Error("the fold stopped waiting for this summary before it was sent")
      // When the view above shows the covered rows, the request names them there and does not quote them again.
      const prompt = armed.inView === undefined ? found.prompt : ({ ...found.prompt, content: [{ type: "text", text: armed.inView }] } as unknown as Message)
      const attempt = armed.attempt
      // Cleared at the end: a throw below means this request never left.
      if (attempt !== undefined) attempt.withheld = true
      // An exact plan carries the rows of its dispatch: rows that arrived since are left out.
      const hostRows = armed.exact ? messages.slice(0, armed.rows.length) : messages.slice(0, -1)
      // The in-view prompt names the planned rows as shown above it. An empty projection sends the host rows
      // as they are, so a row removed or edited since planning would be in neither the request nor the prompt.
      if ((armed.inView !== undefined || armed.exact) && !extendsRows(armed.rows, rowsAnchor(hostRows))) throw new Error("the conversation changed since the summary request was planned")
      const shaped = armed.target === undefined ? [prompt] : [...summaryView(armed.target, armed.rows, hostRows), prompt]
      const limit = outputAllowanceOf(armed.allowance, armed.catalog)
      // The size is judged here, on the messages that are sent and with this answer's own limit. The
      // throw rejects this one call (OpenCode runs the hook inside the request, as with `context`),
      // and `askSession` falls back. Room short of the allowance no longer refuses the call on its
      // own: the answer is asked for only what fits beside the request, down to the floor the host
      // itself uses, and refused only below it.
      const room = summaryRoomLeft(deps, sessionID, shaped, event)
      const floor = limit === undefined ? 1 : Math.min(limit, 1024)
      if (room !== undefined && room < floor) {
        throw new Error(`the summary request leaves ${Math.max(0, Math.floor(room))} tokens for an answer of up to ${limit ?? 1}`)
      }
      event.messages = shaped
      armed.shaped = true
      // Written only when the host gave the request an options object to carry it, and the record
      // names what was written. What is written never exceeds the room beside the request.
      const options = event.options as Record<string, unknown> | undefined
      if (options !== undefined && options !== null && typeof options === "object") {
        const ref = event.model as { providerID?: unknown; id?: unknown } | undefined
        const variants = ref !== undefined
          ? deps.variants?.get(`${String(ref.providerID ?? "")}/${String(ref.id ?? "")}`) ?? null
          : null
        const effort = lowestReasoningEffort(variants) ?? "minimal"
        if (options.reasoningEffort !== "none") options.reasoningEffort = effort
        if (limit !== undefined) {
          const asked = room === undefined ? limit : Math.min(limit, Math.floor(room))
          options.maxTokens = asked
          if (attempt !== undefined) attempt.limit = asked
        }
      }
      if (attempt !== undefined) attempt.withheld = false
    })
  } catch (error) {
    log(`the host has no generate hook; summaries go to the stateless call: ${detailOf(error)}`)
    return
  }
  deps.summaryRoute = route
}

/** The host's rows as a handoff's summary call sends them. Rows that arrived since the projection was
 * made go in too: the more of the coming conversation this request carries, the more of it is cached
 * when the view switches. A projection that cannot be materialised throws: the raw transcript must
 * never be sent in its place. So does one over rows that were edited, moved or added to in the middle
 * since it was planned: it would leave a row out, or summarise one that no longer says that. */
function summaryView(target: ReadonlyArray<ProjectionEntry>, planned: readonly string[], host: Message[]): Message[] {
  if (target.length === 0) return host
  if (!extendsRows(planned, rowsAnchor(host))) throw new Error("the conversation changed since the summary request was planned")
  const entries = extendProjection(target, host)
  const applied = entries === undefined ? host : applyProjection(host, entries)
  if (applied === (host as unknown)) throw new Error("the summary request could not carry the projection")
  return applied as Message[]
}

/** The handoff's hooks, registered with `handoff` "view" or "on". The route is marked by the
 * first `http.request`. `session.generate` reports the cached tokens itself. `holds` is false for "view". */
export async function wireHandoff(deps: ContextDeps, ctx: any, options: { holds?: boolean } = {}): Promise<HandoffState> {
  // One lifecycle for every per-session copy: the machine's record of a session is the owner.
  // When the machine forgets a session, each copy the plugin keeps for it goes too.
  const state: HandoffState = {
    machine: createHandoff({
      onForget: (session) => {
        state.routes.delete(session)
        state.last.delete(session)
        state.sent.delete(session)
        state.held.delete(session)
        state.primedEnded.delete(session)
        if (deps.summaryToolRegistry !== undefined) forgetSummaryToolSession(deps.summaryToolRegistry, session)
      },
    }),
    holds: options.holds !== false,
    routes: new Set(),
    last: new Map(),
    sent: new Map(),
    held: new Map(),
    primedEnded: new Set(),
  }
  deps.handoffState = state
  if (deps.summaryRoute === undefined) await wireSummaryRoute(deps, ctx)
  await ctx.session.hook("http.request", (event: any) => {
    const sessionID = String(event?.sessionID ?? "")
    if (sessionID === "") return
    state.routes.add(sessionID)
    state.machine.observe(sessionID)
  })
  // The turn's own response, not a summary request's: once its answer has begun, its view is in the cache,
  // and a background fold waiting for that may ask for its summary.
  await ctx.session.hook("http.response", (event: any) => {
    if (event?.kind === "generate") return
    openTurnGate(deps, String(event?.sessionID ?? ""))
  })
  return state
}

/** FCT-8.10: the summary registry's own forget hook, wired unconditionally at
 * setup. `wireHandoff`'s `onForget` deletes a forgotten session's summary map
 * beside its other per-session state, but that hook exists only when
 * `handoff !== "off"` — and "off" is the default — so without this hook a
 * forgotten session's map would live until process exit. The host's
 * `session.deleted` is the always-present signal (the event shape upstream
 * DCP uses to evict per-session registries). `wireHandoff` keeps its own
 * `onForget` untouched; both deletes are idempotent. */
export async function wireSummaryToolForget(deps: ContextDeps, ctx: any): Promise<void> {
  await ctx.session.hook("session.deleted", (event: any) => {
    const session = String(event?.sessionID ?? event?.session?.id ?? "")
    if (session === "" || deps.summaryToolRegistry === undefined) return
    forgetSummaryToolSession(deps.summaryToolRegistry, session)
  })
}

/** One model fold: ask the model, commit the text, or take the proposal back.
 *
 * A summariser that fails is not a turn-ending event: the proposal is abandoned
 * and the loop asks the daemon again, which is what moves the ladder on to
 * model-free work. A commit that gets no reply is different — the shim cannot know
 * whether it landed, so it records the token and refuses the turn rather than
 * admitting a projection it cannot confirm. */
async function foldOnce(
  deps: ContextDeps,
  sessionID: string,
  fold: NonNullable<SyncReply["fold"]>,
  model: unknown,
  timeoutMs: number,
  notice: FoldTurn,
  rows: ReadonlyArray<FoldRow>,
  gate?: TurnGate,
  planned?: SessionPlan,
): Promise<FoldOutcome> {
  // Before the model is asked anything: when the ledger already holds this span's
  // findings, the replacement is committed from them and no summariser prompt is sent.
  // `null` means the model must write it, and everything below runs unchanged.
  const fromLedger = await autoFold(deps, sessionID, fold, rows, notice)
  if (fromLedger !== null) return fromLedger
  const prompt = typeof fold.prompt === "string" ? fold.prompt.trim() : ""
  if (prompt.length === 0) {
    log("the daemon proposed a fold without a prompt; abandoning it")
    await abandonFold(deps, sessionID, fold.token)
    return { result: "abandoned", detail: "the fold carried no prompt" }
  }
  // What a fold costs, which nothing recorded before the live pilot was reviewed:
  // the wall time of the model call, the size of the prompt, and the size of the
  // answer against the number the daemon asked for (`summary_target_tokens`) and
  // the number it refuses above (`bound_tokens`). Durations and counts only — the
  // summary's text never reaches a log line (REVIEW-2026-11-13 F2).
  //
  // The size is counted here, in the daemon's own basis, on every route. The answer is measured
  // and reported, never shortened: a summary the daemon accepts must be the summary the model
  // wrote. One `usage` line is written per request, when it ends or when the fold stops waiting
  // for it, so an empty first answer and a failed one before a fallback are both on record.
  let started = Date.now()
  const asked = typeof fold.summary_target_tokens === "number" ? fold.summary_target_tokens : undefined
  const allowed = typeof fold.bound_tokens === "number" ? fold.bound_tokens : undefined
  let text = ""
  let modelMs: number | undefined
  const promptChars = Array.from(prompt).length
  const record = (attempt: SummaryAttempt, outcome: "answered" | "empty" | "failed" | "timeout", failure: string | null, answer?: unknown) =>
    recordSummaryCall(deps, sessionID, { fold: fold.token, attempt, promptChars, outcome, failure, answer })
  const wanted: SummaryCall = {
    live: true,
    fold: fold.token,
    settled: (attempt, result) => {
      if ("error" in result) record(attempt, "failed", classifyFailure(result.error).class)
      else record(attempt, answerTextOf(result.answer).length > 0 ? "answered" : "empty", null, result.answer)
    },
  }
  try {
    // The conversation's start line, written when the plugin turns to the summary model rather
    // than at the daemon's proposal to fold.
    notice.start()
    // A proposal that arrives while this session's previous call is still running is
    // abandoned rather than asked: the call cannot be cancelled, and two concurrent
    // paid requests over the same journal is the failure this map exists to prevent.
    // Abandoning is the outcome a failed summariser has, and it moves the ladder the
    // same way.
    if (generations.has(sessionID)) {
      log(
        `an earlier summary model call for this session is still running; abandoning fold ${fold.token} ` +
          `rather than starting a second`,
      )
      await abandonFold(deps, sessionID, fold.token)
      notice.stopped({ reason: "no-answer" })
      return { result: "abandoned", detail: "a summary model call from this session is still running" }
    }
    // A background fold asks for its summary once its turn has begun answering. The timeout below counts
    // from that moment, not from the proposal.
    if (gate !== undefined) {
      await gate.ready
      started = Date.now()
    }
    const generation = beginGeneration(
      deps,
      sessionID,
      fold.token,
      foldCoverage(fold),
      summaryWork(deps, sessionID, prompt, () => summariserModel(deps, model), model, wanted, fold.output_allowance_tokens, inViewOf(deps, fold, prompt), planned),
    )
    let generated: any
    try {
      generated = await withTimeout(generation.work, timeoutMs, "the model did not answer")
    } catch (error) {
      // The turn stopped waiting, so a summary call that fails from here must not start a fallback.
      wanted.live = false
      wanted.release?.()
      // The turn stops waiting; the request does not. Marking it is what makes the
      // answer that still arrives a late landing rather than a discard, and releasing
      // the slot is what keeps a provider that never answers from ending this
      // session's folding for good: a later fold is a second request rather than a
      // second writer. The daemon-side proposal is deliberately left standing — see
      // `landLateAnswer` — so the answer this call paid for can still be committed.
      generation.given = true
      // While the daemon may still offer the proposal, this record is what keeps a second call from
      // being bought for it, so no other session's record takes its place before then.
      generation.offeredUntil = Date.now() + FOLD_LEASE_MS
      if ((wanted.open?.size ?? 0) > 0) {
        const { late } = detachedOf(deps)
        writeSession(late, sessionID, generation, (id) => (late.get(id)?.offeredUntil ?? 0) > Date.now())
      }
      if (generations.get(sessionID) === generation) generations.delete(sessionID)
      throw error
    }
    text = typeof generated?.text === "string" ? generated.text.trim() : ""
    // The size in the daemon's own basis: code points over four, the division
    // `budget::estimate_tokens` rounds up with, so this count and the daemon's
    // refusal are the same arithmetic on the same text.
    const answered = Array.from(text).length
    const answerTokens = Math.ceil(answered / 4)
    // `ask` spells out the two numbers only when the daemon sent them: an older
    // daemon sends no target, and a log line must not invent one.
    const ask =
      asked === undefined
        ? ""
        : `, asked for at most ${asked} tokens` + (allowed === undefined ? "" : ` of ${allowed} allowed`)
    // Whether the answer fitted, against the two thresholds the daemon published.
    // Both halves matter: over the ask is the overshoot the live pilot measured, and
    // over the bound is the refusal that costs a whole second turn.
    const fit =
      allowed !== undefined && answerTokens > allowed
        ? `, over the ${allowed}-token bound the daemon refuses`
        : asked !== undefined && answerTokens > asked
          ? `, over the ${asked}-token ask` + (allowed === undefined ? "" : ` inside the ${allowed}-token bound`)
          : ""
    modelMs = Date.now() - started
    info(
      `fold ${fold.token}: the summary model answered in ${modelMs} ms with ${answered} chars ` +
        `(${answerTokens} tokens) from a ${promptChars}-char prompt${ask}${fit}`,
    )
  } catch (error) {
    const failure = classifyFailure(error)
    // `withTimeout` rejects with exactly this message (index.ts:512-528), which is
    // the only local way to tell a silence apart from a provider failure. Both stop
    // the turn, but they are not the same event: a silence is the shim's own bound
    // expiring on a call it did make, so the daemon keeps the proposal for the rest
    // of its lease and the answer can still land; a provider failure says nothing
    // about these rows, so the proposal is abandoned unclassified.
    const timedOut = error instanceof Error && error.message === `the model did not answer within ${timeoutMs}ms`
    // The request the fold stopped waiting for. None is open when the host's catalogue is what did
    // not answer: then nothing was asked, no answer can arrive late, and the proposal goes back.
    const open = timedOut ? [...(wanted.open ?? [])] : []
    wanted.open = undefined
    for (const attempt of open) record(attempt, "timeout", null)
    log(
      `the summary model failed (${failure.class}${failure.provider_overflow ? ", context overflow" : ""}); ` +
        (open.length > 0
          ? `fold ${fold.token} stays open for the rest of its lease and the turn stops waiting`
          : `abandoning fold ${fold.token}`),
    )
    if (open.length === 0) await abandonFold(deps, sessionID, fold.token)
    notice.stopped(timedOut ? { reason: "no-answer" } : { reason: "failed", failure: failure.class })
    return { result: "abandoned", detail: failure.detail, failure }
  }
  if (text.length === 0) {
    log(`the summary model returned nothing; abandoning fold ${fold.token}`)
    // The model answered and the answer carried no text: that is the one outcome that
    // positively identifies this proposal's summariser as producing nothing, so it is
    // the reason the daemon records.
    await abandonFold(deps, sessionID, fold.token, "empty")
    notice.stopped({ reason: "no-text" })
    return { result: "abandoned", detail: "the summariser returned empty text", empty: true }
  }
  return commitFold(deps, sessionID, fold.token, foldCoverage(fold), text, notice, {
    started,
    asked,
    allowed,
    via: "model",
    modelMs,
  })
}

/** One commit, whichever producer wrote the text.
 *
 * This is the one place a replacement becomes history, and it is deliberately the same
 * function for both producers: the daemon counts the same tokens against the same
 * `bound_tokens`, the reply carries the same projection, and a failure is classified the
 * same way. The only difference between the two callers is where `text` came from —
 * `foldOnce`'s summariser or a ledger-backed replacement (`autoFold`) — which is what
 * makes the two paths bill identically rather than merely add up the same.
 *
 * `via` appears on the log line only; it never changes what is sent or what is returned. */
/** How a commit's reply, or its failure, reads. One closed set for every route that commits. */
type CommitLanding =
  | {
      readonly result: "committed"
      /** The journal already held this answer: the daemon applied nothing. */
      readonly alreadyHeld: boolean
      readonly projection: ReadonlyArray<ProjectionEntry> | undefined
    }
  | { readonly result: "unresolved"; readonly code: UnresolvedCode }
  | { readonly result: "refused"; readonly code: string; readonly message: string }

/** The one place a commit's reply, or its failure, is classified and its bookkeeping written.
 *
 * The ordinary commit (`commitFold`) and a late answer (`landLateAnswer`) both call this, so
 * an answer that arrives after its turn stopped waiting is classified and recorded exactly as
 * one that arrives inside it. A post-commit failure, a floor and a lost reply are all outcomes
 * the daemon may or may not have applied: each is recorded as unresolved, so the next sync
 * reconciles it before anything else. Any other daemon refusal is the daemon's answer, and
 * the caller decides what it means. A committed reply records the handles its projection
 * carried, which is what `knownBlocks` reads before the next commit. */
async function landCommit(
  deps: ContextDeps,
  sessionID: string,
  token: string,
  coverage: FoldCoverage,
  text: string,
  until = 0,
): Promise<CommitLanding> {
  const unresolved = (code: UnresolvedCode): CommitLanding => {
    // C5 (c): the commit may be durable and may not be. The record is what makes the next
    // sync reconcile it before anything is admitted.
    oweReconciliation(deps, sessionID, {
      fold_token: token,
      span: coverage.sources.length > 0 ? coverage.sources : undefined,
      count: coverage.count,
    })
    return { result: "unresolved", code }
  }
  // The array remembered for a retry rests on the projection this commit replaces.
  deps.requests?.delete(sessionID)
  try {
    // The same timeout the sync calls use: `deps.daemonTimeoutMs` is the caller's
    // bound on this turn, and a commit that ignored it would be the one unbounded
    // call in the middle of a bounded turn.
    const reply = (await capacityCall(
      (timeout) => deps.backend.call({ verb: "commit", session: sessionID, fold: token, summary: text }, timeout),
      deps.daemonTimeoutMs ?? deps.settings.daemon_request_timeout_ms, until,
    )) as CommitReply
    // The daemon repeats the post-commit projection on this reply, so the turn
    // can dispatch the history the commit wrote without a second sync
    // (project/src/main.rs:777-778). A reply that carries none — or carries a
    // shape that is not an array — leaves the caller nothing to dispatch.
    const projection = Array.isArray(reply.projection) ? reply.projection : undefined
    if (projection !== undefined) noteCarried(deps, sessionID, projection)
    return { result: "committed", alreadyHeld: reply.applied === false, projection }
  } catch (error) {
    if (isDaemonError(error)) {
      // A floor persistence error is emitted after the commit was applied, and
      // `post_commit` is any failure after the commit became durable: the fold landed
      // whatever the reply said. The token must be reconciled before this session can
      // prepare another fold, so none of these is an abandonment.
      if (
        error.code === "commit_unresolved" ||
        error.code === "floor" ||
        error.code === "post_commit" ||
        error.code === "session_capacity"
      ) {
        return unresolved(error.code)
      }
      return { result: "refused", code: error.code, message: error.message }
    }
    // Refused before it was sent: the daemon never saw this commit, and the fold still stands.
    if (error instanceof QueueFull) return { result: "refused", code: error.code, message: error.message }
    // No reply within the timeout. The commit may or may not be in the journal;
    // only the next sync's reconciliation can say, and no admission may happen
    // before that answer.
    return unresolved("no_reply")
  }
}

/** One commit, whichever producer wrote the text.
 *
 * This is the one place a replacement becomes history, and it is deliberately the same
 * function for both producers: the daemon counts the same tokens against the same
 * `bound_tokens`, the reply carries the same projection, and a failure is classified the
 * same way (`landCommit`). The only difference between the two callers is where `text` came
 * from — `foldOnce`'s summariser or a ledger-backed replacement (`autoFold`) — which is what
 * makes the two paths bill identically rather than merely add up the same.
 *
 * `via` appears on the log line only; it never changes what is sent or what is returned. */
async function commitFold(
  deps: ContextDeps,
  sessionID: string,
  token: string,
  coverage: FoldCoverage,
  text: string,
  notice: FoldTurn,
  timing: {
    started: number
    asked?: number
    allowed?: number
    via: "model" | "ledger"
    modelMs?: number
  },
): Promise<FoldOutcome> {
  const landing = await landCommit(deps, sessionID, token, coverage, text, timing.started + FOLD_LEASE_MS)
  if (landing.result === "committed") {
    if (landing.alreadyHeld) info(`fold ${token} was already committed; the journal says so`)
    info(
      `fold ${token}: committed in ${Date.now() - timing.started} ms ` +
        (timing.via === "model"
          ? `(model ${timing.modelMs ?? "?"} ms)`
          : "(ledger-backed, no model call)"),
    )
    notice.landed()
    return { result: "committed", projection: landing.projection }
  }
  if (landing.result === "unresolved") {
    notice.unknown()
    return { result: "unresolved", code: landing.code }
  }
  log("the daemon refused the commit")
  info(
    `fold ${token}: refused after ${Date.now() - timing.started} ms with ${text.length} chars` +
      (timing.asked === undefined ? "" : `, asked for at most ${timing.asked} tokens`) +
      (timing.allowed === undefined ? "" : ` of ${timing.allowed} allowed`),
  )
  notice.stopped({ reason: "refused" })
  return { result: "abandoned", detail: landing.message }
}

/** Why the shim is taking a proposal back, when it knows.
 *
 * The daemon keeps a refusal memory that stands a span down after a second refusal,
 * and it records into it only for an abandonment that says the summariser produced
 * nothing for this proposal: `"empty"` for an answer that carried no text. Every
 * other abandonment is unclassified and travels with no reason at all — a proposal
 * taken back for cancellation or supersession is not a summary these rows refused,
 * and the daemon is told nothing it would remember.
 *
 * A timeout is deliberately not on this list. The turn stops waiting, the proposal
 * stays standing for the rest of its lease so the answer that still arrives can be
 * committed, and a silence is never remembered against the rows. */
type AbandonReason = "empty"

/** Gives a proposal back. True when the daemon answered, and the proposal has ended. */
async function abandonFold(
  deps: ContextDeps,
  sessionID: string,
  token: string,
  reason?: AbandonReason,
): Promise<boolean> {
  try {
    // Same bound as the commit it is undoing — see `foldOnce`.
    await deps.backend.call(
      { verb: "abandon", session: sessionID, fold: token, ...(reason === undefined ? {} : { reason }) },
      deps.daemonTimeoutMs ?? deps.settings.daemon_request_timeout_ms,
    )
    return true
  } catch {
    log("abandon failed")
    return false
  }
}

/** One line per summary request, written where its outcome is known.
 *
 * Sizes, durations and a class only: never the prompt, the answer, a row, a handle,
 * an error body or a path. `usage` and `costUsd` are what `session.generate` reported. They
 * are null on the stateless route, whose answer is `{ text: string }` only: a number invented
 * here would be a receipt nobody could check. */
function recordSummaryCall(
  deps: ContextDeps,
  sessionID: string,
  call: {
    fold: string
    attempt: SummaryAttempt
    promptChars: number
    outcome: "answered" | "empty" | "failed" | "timeout"
    failure: string | null
    /** The host's answer, which states tokens and cost on the session route only. */
    answer?: unknown
  },
): void {
  const ref = call.attempt.model as { providerID?: unknown; id?: unknown; variant?: unknown } | undefined
  const answerChars = call.outcome === "answered" || call.outcome === "empty" ? Array.from(answerTextOf(call.answer)).length : null
  const provider = typeof ref?.providerID === "string" ? ref.providerID : ""
  const id = typeof ref?.id === "string" ? ref.id : ""
  deps.events?.append("usage", sessionID, {
    call: "summary",
    fold: call.fold,
    // The model that served the request: the cheaper variant only when the request got it.
    model: provider !== "" && id !== "" ? `${provider}/${id}` : id !== "" ? id : provider,
    variant: typeof ref?.variant === "string" ? ref.variant : null,
    promptChars: call.promptChars,
    answerChars,
    answerTokens: answerChars === null ? null : Math.ceil(answerChars / 4),
    // The output limit the request carried, when the session route wrote one; null on the stateless route.
    output_limit: call.attempt.limit,
    ms: Date.now() - call.attempt.started,
    // True for the one duplicate a fold may ask when a call passes the wait limit.
    duplicate: call.attempt.duplicate,
    outcome: call.outcome,
    failure: call.failure,
    usage: usageOf(call.answer),
    costUsd: costOf(call.answer),
  })
}

/** The token counts `session.generate` reports, or null when the answer states none. */
function usageOf(answer: unknown): { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number } | null {
  const tokens = (answer as any)?.tokens
  if (tokens === null || typeof tokens !== "object") return null
  const whole = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0)
  return {
    input: whole(tokens.input),
    output: whole(tokens.output),
    reasoning: whole(tokens.reasoning),
    cacheRead: whole(tokens.cache?.read),
    cacheWrite: whole(tokens.cache?.write),
  }
}

function costOf(answer: unknown): number | null {
  const cost = (answer as any)?.cost
  return typeof cost === "number" && Number.isFinite(cost) ? cost : null
}

/** What the daemon means when it declines to move.
 *
 * `PROTOCOL-V2.md:56` puts the machine name of the declined gate in
 * `certificate.reason`. This table is the only place the shim interprets it: a
 * `not_converged` terminal is not "the work budget was spent" — that sentence was
 * false whenever a gate declined and no time was spent, which is the normal way
 * this terminal arrives (`project/src/main.rs:1748-1786`). An unknown name is
 * reported verbatim rather than replaced by a guess.
 */
const NON_CONVERGENCE_CAUSES: Record<string, string> = {
  nudge_declined:
    "`nudge_declined`: its growth, mass or tier gate is not yet due, so no fold was started",
  benefit_below_floor:
    "`benefit_below_floor`: it planned a fold, but the release it would buy is below its configured floor",
  stalled_summary_gain:
    "`stalled_summary_gain`: a summary is already recorded for that episode and did not shrink it",
}

function terminalRefusal(
  terminal: NonNullable<SyncReply["terminal"]>,
  lastFailure?: Failure,
  extra?: Record<string, unknown>,
  gate?: string,
): Refusal {
  // The daemon's terminal block is reported as it arrived; this hook only adds
  // what it counted itself (C5: moves committed, deficit, the reason a digest was
  // taken). Nothing here is a diagnosis the daemon did not make.
  const evidence = { ...terminal, ...(extra ?? {}) }
  if (terminal.kind === "irreducible") {
    return new Refusal(
      "irreducible",
      `the daemon has no move of any class left: every row outside the protected minimum is condensed or ` +
        `cannot be merged, split or rolled up. ${JSON.stringify(terminal.certificate ?? {})}`,
      evidence,
    )
  }
  if (terminal.kind === "not_converged") {
    // N11: the sentence names the gate the daemon actually declined on. It is not a
    // work-budget report — the shim is the only side that can spend a work budget,
    // and when it does, it says so itself (see the deadline arm of the loop).
    const certificate = terminal.certificate
    const named =
      certificate !== null && typeof certificate === "object"
        ? (certificate as Record<string, unknown>).reason
        : undefined
    const cause =
      typeof named === "string" && named.length > 0
        ? NON_CONVERGENCE_CAUSES[named] ?? `\`${named}\`: the daemon's own name for the gate that stayed shut`
        : "no gate was named, which is a turn that declined without saying why"
    return new Refusal(
      "not_converged",
      `the daemon made no move while the conversation was over target: ${cause}.` +
        `${gate !== undefined ? ` ${gate}` : ""} ` +
        `The committed state is durable and the next attempt resumes from it ` +
        `(${JSON.stringify(terminal.progress ?? {})}, remaining ${JSON.stringify(terminal.remaining ?? {})}, ` +
        `certificate ${JSON.stringify(certificate ?? {})})`,
      evidence,
    )
  }
  if (terminal.kind === "summariser_unavailable") {
    return new Refusal(
      "summariser_unavailable",
      `model-free moves are exhausted, model moves remain, and the summariser failed ` +
        `(${String(terminal.error ?? "no detail")}${lastFailure ? `; last model failure: ${lastFailure.class}` : ""}); ` +
        `the span is still pending`,
      evidence,
    )
  }
  return new Refusal("over_budget", "the daemon reports a terminal state this hook cannot act on", evidence)
}

/** The context hook, extracted so a check can drive it without a live session.
 *
 * The loop is the plan's §C5: `sync` → materialise → measure → if over and a fold
 * is pending, generate and commit; if over and no fold is pending, `sync` again
 * with the measured deficit; stop on admission or on a terminal state. The work
 * budget is a cooperative stopping point read *between* moves: the first move is
 * always allowed, an in-flight move is never interrupted, and only the budget (or
 * a daemon that repeats itself) ends the loop without a terminal reason. */
/** Gate 2 of the synthetic summary arm (FCT-5a): whether this turn's event
 * declares `summary_lookup`. The host has sent both shapes for `event.tools` —
 * an array of names or `{name}` specs, and the name-keyed record this plugin's
 * own context fixtures model (`checks/accounting.ts`: `tools: { read: … }`) —
 * so either counts, and nothing else does: absent or primitive `tools`, a tool
 * list without the name, a record without the own key, and a null or primitive
 * event are all undeclared. The array arm is byte-equivalent to the inline
 * predicate this replaces; the record arm is the FCT-8.10 repair. */
export function summaryToolDeclared(event: unknown): boolean {
  if (event === null || typeof event !== "object") return false
  const tools = (event as { tools?: unknown }).tools
  if (Array.isArray(tools)) {
    return tools.some(
      (t: unknown) => (typeof t === "string" ? t : t && (t as { name?: unknown }).name) === SUMMARY_TOOL,
    )
  }
  if (tools !== null && typeof tools === "object") return Object.hasOwn(tools, SUMMARY_TOOL)
  return false
}

/** The session an event belongs to, read without trusting anything else. */
function sessionOf(event: any): string {
  const id = event?.sessionID ?? event?.session?.id ?? event?.session
  return typeof id === "string" && id.length > 0 ? id : "unknown"
}

/** Rule ids carried by a refusal's evidence, deduplicated. Structural names only. */
function rulesOf(evidence: Record<string, unknown>): string[] {
  const names = new Set<string>()
  for (const key of ["violations", "introduced"]) {
    const list = evidence[key]
    if (!Array.isArray(list)) continue
    for (const entry of list) {
      const rule = (entry as { rule?: unknown } | null)?.rule
      if (typeof rule === "string") names.add(rule)
    }
  }
  const direct = evidence.rules
  if (Array.isArray(direct)) for (const rule of direct) if (typeof rule === "string") names.add(rule)
  return [...names].sort()
}

/**
 * Every refusal this hook makes is recorded once, here, rather than at each of the
 * twenty-odd throw sites: one shape, no site to forget. A refusal is a decision the
 * caller must see, so the record happens on the way out and never swallows.
 */
export async function handleContext(deps: ContextDeps, event: any): Promise<void> {
  // Entry to exit, for every turn: the fold runs inline on the request the model is
  // waiting for, so this is the shim's own cost on the user's path. A duration only —
  // the turn's rows, prompt and summaries never reach a log line.
  const entered = Date.now()
  // One record for this turn's flip notices. `foldOnce` writes the start line at
  // the paid call, the turn writes the completion notice when it committed, and
  // the `finally` here closes the turn: a start line that was followed by neither
  // ends with one sentence about how the folding ended, and a turn that never
  // called the model writes nothing at all.
  const notice = new FoldTurn({
    record: (detail) => deps.events?.append("notice", sessionOf(event), detail),
    show: (text) => deps.notify?.show(text, sessionOf(event)),
    shown: deps.notify != null,
  })
  /** Elapsed time this turn spent waiting on summary workers it awaited, in ms.
   * Held out here so the refusal seam below stamps it on every refusal — sendSync,
   * terminalRefusal, foldCoverage and the loop arms alike — instead of depending on
   * each throw site remembering to carry it. */
  const blocked = { ms: 0 }
  try {
    await runContext(deps, event, notice, blocked)
  } catch (error) {
    if (error instanceof Refusal) {
      const evidence = (error.evidence ?? {}) as Record<string, unknown>
      const blocked_ms = typeof evidence.blocked_ms === "number" ? evidence.blocked_ms : blocked.ms
      deps.events?.append("refusal", sessionOf(event), {
        code: error.code,
        deficit: typeof evidence.deficit === "number" ? evidence.deficit : null,
        rules: rulesOf(evidence),
        budget: typeof evidence.budget === "number" ? evidence.budget : null,
        messages: typeof evidence.messages === "number" ? evidence.messages : null,
        blocked_ms,
      })
      if (typeof evidence.blocked_ms !== "number") {
        throw new Refusal(error.code, error.message, { ...evidence, blocked_ms })
      }
    }
    throw error
  } finally {
    notice.settle()
    info(`context hook: ${Date.now() - entered} ms`)
  }
}

async function runContext(deps: ContextDeps, event: any, notice: FoldTurn, blocked: { ms: number }): Promise<void> {
  const { options, windows, settings } = deps
  if (deps.enabled === false) return
  const sessionID = String(event?.sessionID ?? "")
  if (!sessionID) return
  // The session's next context call ends a background fold's wait for its turn: that turn is over.
  openTurnGate(deps, sessionID)
  const model = event?.model ?? {}
  const key = modelKey(model)
  const messages = messagesOf(event?.messages)
  // FCT-5a: the synthetic summary arm is per-turn — the registry empties at
  // turn start and `declared` is read off this event's own tool list. The env
  // opt-in is re-read here because setup's const is out of scope in this
  // function; the placement's registration gate (gate 1) keeps a stale read
  // inert, since registration only happens under the same predicate at setup.
  const summaryToolOn = process.env.FOLDER_OC2_SUMMARY_TOOL === "1"
  // FCT-8.10: turn start clears only this session's registrations, keyed by
  // `sessionID` — the key `summary_lookup`'s execute resolves its caller by,
  // never `key` above (that is the model key, and placements keyed by it
  // would never meet a lookup). Another session's pairs stay answerable by
  // its own calls until its own turn start or a forget hook drops them. No
  // sessionID, no clear: never another session's map, and no entry is
  // created here.
  if (sessionID.length > 0) deps.summaryToolRegistry?.get(sessionID)?.clear()
  const summaryToolDeclaredNow = summaryToolDeclared(event)
  if (messages.length === 0) {
    // F5: an empty array is not a turn the host meant to send, and it is not "a
    // session with no rows" either — that is about the daemon's history. A request
    // with no messages is one the provider rejects, so the validator is asked here
    // and its verdict is the refusal: dispatching `[]` untouched would put the
    // failure somewhere no evidence of ours points at.
    const empty = validateStructure(messages)
    if (!empty.ok) {
      const refusal = hostInvalid(empty.violations, messages)
      log(refusal.message)
      throw refusal
    }
    return
  }
  const limit = Number(options.contextLimit ?? 0) || windows.get(key) || 0
  // F2: one cause gets one refusal whatever is known about the window. A message
  // list this module cannot measure has no size at all — a value that will not
  // serialise and one that contains itself both throw in the counter — and the
  // empty measurement an error would otherwise become is the smallest request there
  // is, so admitting on it would be the exact failure this gate exists to prevent.
  // Nothing can be shown to fit, and the turn is refused here, before either arm
  // decides anything else.
  const unmeasurable = (detail: string): never => {
    const refusal = new Refusal(
      "over_budget",
      `the request's message list cannot be measured (${detail}), so nothing here can be shown to fit ` +
        `${limit > 0 ? `a ${limit}-token window` : "the host's window, which is unknown"}; this turn is refused ` +
        `rather than admitted on a zero measurement`,
      { unmeasurable: detail, contextLimit: limit > 0 ? limit : null, messages: messages.length },
    )
    log(refusal.message)
    throw refusal
  }
  /** The sizes this hook needs for the turn, refused as one cause when any of them
   * cannot be taken. The unknown-window arm records all three, so measuring only the
   * message list there would leave the same raw throw in the other two. */
  const sizes = (): { counted: Measurement; overhead: number; idless: number } => {
    try {
      return { counted: measure(messages), overhead: overheadOf(event).chars, idless: carriedChars(messages) }
    } catch (error) {
      if (!(error instanceof Unmeasurable)) throw error
      return unmeasurable(error.detail)
    }
  }
  if (!(limit > 0)) {
    // R10: an unknown window is a size question and never a structural one. The
    // size gate cannot run without a window, so the request goes out as the host
    // built it (PLAN.md:29) — but the structure is still checked, because an array
    // failing the validator is refused whatever is known about the window. This is
    // the discriminating case: a later edit that returns early before the
    // validator passes every known-window assertion and fails this one.
    const unknownWindowStructure = validateStructure(messages)
    if (!unknownWindowStructure.ok) {
      const refusal = hostInvalid(unknownWindowStructure.violations, messages)
      log(refusal.message)
      throw refusal
    }
    // Without a window there is no target to sync against, so a commit whose reply was lost cannot be
    // reconciled on this model, and nothing is admitted over it here either.
    const unresolved = lostCommits(deps).get(sessionID)
    if (unresolved !== undefined) {
      const refusal = new Refusal(
        "commit_unresolved",
        `whether fold ${unresolved.fold_token} landed is unknown, because its commit got no clear answer, and no context window is known for ` +
          `${key}, so it cannot be reconciled here; send the next turn on a model whose window is known, or set the ` +
          `plugin's contextLimit`,
        { fold_token: unresolved.fold_token, span: unresolved.span ?? null, outstanding: true, model: key },
      )
      log(refusal.message)
      throw refusal
    }
    // ... and the skipped gate is recorded, so the residual is countable rather
    // than invisible: this is the only path that writes this kind.
    deps.events?.append("size_gate", sessionID, {
      outcome: "skipped",
      reason: "no context window known",
      model: key,
    })
    const sized = sizes()
    if (deps.measured !== undefined) writeSession(deps.measured, sessionID, {
      ...sized.counted,
      overhead: sized.overhead,
      idless: sized.idless,
      ids: contentIdentity(messages, serialiseBody(messages)),
    })
    // ... and the turn itself, because it is dispatched. No gate ran here, so the
    // record says `tier: null` and leaves the bound and the budget null rather
    // than inventing numbers for a window nobody knows: what it must still carry is
    // that this array went out and why nothing was folded.
    deps.events?.append("admission", sessionID, {
      tier: null,
      est: sized.counted.tokens,
      upper: null,
      budget: null,
      model: key,
      messages: messages.length,
      dispatch: "host",
      reason: "no context window known",
      blocked_ms: blocked.ms,
    })
    log(`no context window known for ${key}; the request is left untouched`)
    return
  }

  const policy: ModelPolicy | undefined = settings.models[key]
  const kind = policy?.kind ?? "unbounded"
  const framingBytes = policy?.framing_bytes ?? 0
  if (policy === undefined) {
    log(`no boundedness record for ${key}; counting it as unbounded and admitting in the estimated tier only`)
  }

  const calibration =
    deps.calibration?.get(key) ??
    calibrationOf({
      kind,
      prior: settings.estimator_prior_tokens_per_char,
      safetyFactor: settings.estimator_safety_factor,
      overflowStep: settings.overflow_step,
      maxOverflows: settings.max_consecutive_overflows,
    })
  deps.calibration?.set(key, calibration)
  // The refusal for a list that will not measure is `unmeasurable` above: one cause,
  // one reason code, whichever arm reaches it first.
  // Perf prototype: every counter in this hook reads one serialisation per array.
  // Arrays are not mutated inside the hook, and the map dies with it.
  const bodies = new Map<unknown, string | undefined>()
  // The host array is serialised message by message, so the same text also
  // carries the sync request's rows (`rowsText` below).
  let messageTexts: string[] | undefined
  // P2: each array's per-element text, and each host message's text by identity.
  const partsOf = new Map<unknown, string[]>()
  let hostText: Map<unknown, string> | undefined
  const bodyOf = (array: unknown): string | undefined => {
    if (bodies.has(array)) return bodies.get(array)
    let text: string | undefined
    if (array === messages && messages.every((message) => message !== null && typeof message === "object" && !Array.isArray(message))) {
      try {
        const texts = messages.map((message) => JSON.stringify(message) as string | undefined)
        if (texts.every((entry) => typeof entry === "string")) {
          messageTexts = texts as string[]
          text = "[" + messageTexts.join(",") + "]"
          partsOf.set(array, messageTexts)
          hostText = new Map(messages.map((message, at) => [message, (messageTexts as string[])[at]]))
          if (PROTO_VERIFY && text !== JSON.stringify(messages)) throw new Error("proto: joined body drifted")
          bodies.set(array, text)
          return text
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("proto:")) throw error
      }
    }
    if (hostText !== undefined && Array.isArray(array) && Object.getPrototypeOf(array) === Array.prototype) {
      try {
        const known = hostText
        const parts = array.map((entry) =>
          entry !== null && typeof entry === "object" && !Array.isArray(entry)
            ? (known.get(entry) ?? (JSON.stringify(entry) as string | undefined))
            : undefined,
        )
        if (parts.every((part) => typeof part === "string")) {
          text = "[" + parts.join(",") + "]"
          if (PROTO_VERIFY && text !== JSON.stringify(array)) throw new Error("proto: joined array drifted")
          partsOf.set(array, parts as string[])
          bodies.set(array, text)
          return text
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("proto:")) throw error
      }
    }
    if (Array.isArray(array)) {
      try {
        text = JSON.stringify(array)
      } catch {
        text = undefined
      }
    }
    bodies.set(array, text)
    return text
  }
  const count = (array: unknown): Counter => {
    try {
      const body = bodyOf(array)
      return countRequestWithBody(array, { kind, ratio: calibration.ratio, framingBytes }, body, partsOf.get(array))
    } catch (error) {
      if (!(error instanceof Unmeasurable)) throw error
      return unmeasurable(error.detail)
    }
  }

  /** Estimated tokens of the arriving step: the trailing run of tool-result
   * messages (when the model is continuing a tool loop), or the newest message
   * alone otherwise (e.g. a user message or a lone assistant message). Walking
   * back to the last `user` message would sum the entire unprojected history in
   * a long tool loop. A step the counters cannot walk estimates at 0, so a
   * settle wait simply does not engage for it. */
  const arrivingStepTokens = (): number => {
    let from = messages.length
    while (from > 0 && (messages[from - 1] as { role?: unknown })?.role === "tool") from--
    const step = from === messages.length ? messages.slice(-1) : messages.slice(from)
    let total = 0
    try {
      for (const message of step) total += count([message]).est
    } catch {
      return 0
    }
    return total
  }

  const hostStructure: Structure = validateStructure(messages)
  if (!hostStructure.ok) {
    const refusal = hostInvalid(hostStructure.violations, messages)
    log(refusal.message)
    throw refusal
  }

  // The host array is measured before anything else happens to it: an array the
  // counters cannot walk has no size at all, and the empty measurement an error
  // would otherwise become is the smallest request there is. Measuring here also
  // means the daemon is never asked about a request that could not be admitted on
  // its own if the daemon turns out to be unavailable.
  const hostCount: Counter = count(messages)

  const overhead = overheadOf(event)
  const overheadTokens = estimateChars(overhead.chars, calibration.ratio)
  // F12: the host sized `options.maxTokens` from its *unprojected* history before
  // this hook ran, so once a session's history has outgrown the window that field
  // is the 1,024 floor and reading it would make the budget depend on a value this
  // hook is about to overwrite. The reserve is taken from the catalog instead.
  const hostMaxTokens = Number((event?.options as { maxTokens?: unknown } | undefined)?.maxTokens ?? 0) || 0
  const catalogOutputLimit = Number(model?.limit?.output ?? 0) || 0
  // What the answer may ask for when the hook's model states no limit: the catalogue's own,
  // up to the bound above. It caps the answer only. The reserve below stays the
  // configured floor, so the input budget does not shrink for a model with a large limit.
  const lookedUp = catalogOutputLimit > 0 ? 0 : Math.min(await catalogOutputOf(deps, model), LOOKED_UP_OUTPUT_MAX)
  // The reserve is the planning target. After reductions, the actual
  // answer must still fit its configured floor and the catalogue ceiling.
  const reserve = Math.max(catalogOutputLimit, settings.output_reserve_floor)
  noteSummaryRoom(deps, sessionID, { limit, margin: settings.admission_margin, kind, framingBytes, calibration })
  const planningBudget = inputBudget({
    contextLimit: limit,
    outputLimit: reserve,
    outputReserveFloor: reserve,
    admissionMargin: settings.admission_margin,
    overheadTokens,
  })
  const floorBudget = limit - settings.admission_margin - overheadTokens - settings.output_floor_tokens
  const budget = planningBudget > 0 ? planningBudget : floorBudget
  const dispatchBudget = Math.max(budget, floorBudget)
  if (!(budget > 0)) {
    const refusal = new Refusal(
      "over_budget",
      `a ${limit}-token window reserves ${Math.max(catalogOutputLimit, settings.output_reserve_floor)} for the answer ` +
        `and ${settings.admission_margin} as margin, leaving no room for a message list; this turn is refused here`,
      { contextLimit: limit, catalogOutputLimit, hostMaxTokens, overheadTokens, reserve: settings.output_reserve_floor },
    )
    log(refusal.message)
    throw refusal
  }

  /** C6.5: restate the output limit from the array that will actually be sent.
   *
   * Without this the host's pre-hook value (1,024 once history outgrows the window)
   * is what the provider gets, and every reply is cut at the floor. `need` is how
   * much input must still go before the answer can leave the floor. */
  /** The pure half of the output limit: the room the answer gets once `admittedInput` is admitted,
   * or why it has none. It writes nothing, so a size check may run on an array that is not the one
   * this request sends (the handoff keeps such a check for planning a later summary call). */
  const roomFor = (
    admittedInput: number,
  ): { ok: true; maxTokens: number } | { ok: false; need: number; ceiling: number; room: number } => {
    const room = outputLimit({
      contextLimit: limit,
      // A model object the host did not describe must not hand the answer the whole
      // window: `catalogOutputLimit === 0` means "the catalogue said nothing", and
      // passing `limit` here made `maxTokens` the context size (1,048,576 against a
      // 1M window), which a provider rejects outright ("Invalid max_tokens value, the
      // valid range is [1, 393216]"). The configured reserve floor is the number this
      // hook already charges the answer at (`reserve` above), so the fallback is the
      // same policy on both sides instead of an accidental "give it everything".
      catalogOutputLimit: catalogOutputLimit > 0 ? catalogOutputLimit : lookedUp > 0 ? lookedUp : settings.output_reserve_floor,
      admittedInput,
      margin: settings.admission_margin,
      floor: settings.output_floor_tokens,
    })
    if (!room.ok) {
      return {
        ok: false,
        // F10: a floor the window can never reach is not something a fold can fix.
        // `need` stays the distance the ladder would ask for, and `ceiling` is the
        // best the window could give with an empty input, so the caller can refuse
        // instead of buying moves that cannot converge.
        need: Math.max(1, Math.ceil(settings.output_floor_tokens - room.room)),
        ceiling: room.ceiling,
        room: room.room,
      }
    }
    return { ok: true, maxTokens: room.maxTokens }
  }
  /** The answer room of the last request `setOutputLimit` accepted. */
  let answerRoom: number | null = null
  /** The one step that writes the answer's limit to this request. */
  const setOutputLimit = (admittedInput: number): { ok: true } | { ok: false; need: number; ceiling: number; room: number } => {
    const room = roomFor(admittedInput)
    if (!room.ok) return room
    answerRoom = room.maxTokens
    // No F11 guard on this arm. The old one compared `room.room` — a field the
    // accepted arm does not carry — so it read `undefined` and never fired, and the
    // only repair that keeps its stated intent (`maxTokens < reserve`) refuses every
    // model whose catalogue caps the answer below the configured reserve: a
    // legitimate, conservative configuration that checks/hook.ts:588 exercises.
    // Nothing is lost by dropping it: the accepted arm already refuses below the
    // floor (`!room.ok` above), and a limit clamped under the reserve is room the
    // size gate withheld, not room the answer lost.
    const holder = (event as { options?: Record<string, unknown> } | undefined)?.options
    if (holder !== undefined && holder !== null && typeof holder === "object") {
      holder.maxTokens = room.maxTokens
    } else {
      log("the host's request carries no options object; the output limit is left as the host set it")
    }
    return { ok: true }
  }
  // The carried remainder is measured the same way, and by the same rule: a list
  // that cannot be measured is refused with the reason code and words the count
  // above would have given it, because it is the same body throwing in both places.
  const carried = (() => {
    try {
      return carriedChars(messages)
    } catch (error) {
      if (!(error instanceof Unmeasurable)) throw error
      return unmeasurable(error.detail)
    }
  })()
  // N3 (PROTOCOL-V2 l.31): the wire's `target_tokens` is a budget in the daemon's
  // own billing basis — characters over four — not in the shim's estimator. The two
  // bases differ by the estimator's calibration (0.3125 × 1.05 = 0.328125 per char
  // against the daemon's 0.25), so counting the carried remainder with the estimator
  // and handing the number over made every carried character 1.31× as expensive in
  // the budget as the daemon would ever bill it for; the shipped estimator would
  // have done the same to the overhead. Both are therefore counted in chars/4 here,
  // and the message budget keeps the composition the shim already gates on
  // (`inputBudget`: window − answer reserve − admission margin − overhead). The
  // shim's own gate (`decideSize`) stays in estimator units, where its safety factor
  // belongs: this conversion is the wire's, not the gate's. */
  const daemonBasis = (chars: number): number => Math.ceil(chars / 4)
  const daemonBudget = inputBudget({
    contextLimit: limit,
    outputLimit: reserve,
    outputReserveFloor: reserve,
    admissionMargin: settings.admission_margin,
    overheadTokens: daemonBasis(overhead.chars),
  })
  const admissionTarget = Math.max(1, daemonBudget - daemonBasis(carried))
  // `max_context_pressure` is "the share of the window at which a projection is
  // over budget" (docs/settings.md, the settings table), so its denominator is the **window**, not
  // the admission budget: for `contextLimit` 1,048,576 and share 0.1 the band is
  // 104,858. Three figures are easy to confuse here and only one is the contract:
  // the admission budget of the live 4203 session was 1,027,743 (0.1 × that is
  // 102,774, which is *not* the band), and 0.1 × the effective input (window minus
  // reserve and margin) would be 99,012 — also not the band. The band is taken from
  // the window and then had the unbilled carried content subtracted, because
  // `target_tokens` is a budget for what the daemon bills.
  //
  // This was parsed and then never read: the wire's `target_tokens` was the
  // *admission* budget, the point at which the request would be refused, so the
  // daemon's `within` meant "there is still room", not "the context is inside the
  // band it is supposed to stay in". The same live session shows what that costs:
  // budget 1,027,743 with `max_context_pressure: 0.1` — a band at 104,858 — and
  // folds that landed at 128,543, 150,809, 186,063 and 217,722 tokens, each a real
  // fold and each answered `within` because the request still fitted the admission
  // budget.
  //
  // The daemon only *offers* a fold inside the band, and stops offering once
  // `tokens <= target_tokens`, so stating the band as the target is what lets it go
  // on folding until the projection is back inside it. This only ever lowers the
  // target (the band is below the admission budget for every legal share ≤ 1), and
  // `max_folds_per_turn`, the repeated-span guard, the 1024-token release floor and
  // the structural floor still bound the loop, so a projection that cannot reach the
  // band converges to a documented refusal instead of a search.
  const pressureTarget = Math.max(
    1,
    Math.floor(limit * settings.max_context_pressure) - daemonBasis(carried),
  )
  let target = Math.min(admissionTarget, pressureTarget)
  // PROTOCOL-V2 l.31: `deficit` is how far the previous measured request ran over
  // `target_tokens`, and it travels in the same unit `target_tokens` does — the
  // daemon's chars/4. An estimator figure cannot stand in for it: `verdict.est` and
  // `verdict.deficit` bill 0.328125 tokens per character where the daemon bills
  // 0.25, so subtracting the (chars/4) target from one of them overstates the
  // overshoot by ~31 % and asks the daemon for room it does not need. Measure the
  // array that went out instead — the daemon's own count of it (`reply.tokens`) when
  // the reply carried one — and floor at zero: a request inside the budget owes
  // nothing.
  const deficitOf = (array: ReadonlyArray<Message>, measured?: number): number => {
    const counted =
      typeof measured === "number"
        ? measured
        : (() => {
            try {
              return measureWithBody(array, bodyOf(array), partsOf.get(array)).tokens
            } catch {
              return 0
            }
          })()
    return Math.max(0, Math.floor(counted - target))
  }

  // What the daemon is told about the wire. Only the shim sees the array it
  // actually dispatches, so the sizes cross the boundary as numbers: the message
  // triple counted by `measure` (the same code path the gate counts with, so the
  // two can never describe different requests) and the overhead outside it. An
  // entry is offered only while every part the triple does not cover is unchanged
  // — a changed tool set, a grown id-less row or different id-bearing rows is
  // re-measured, never served from a number that described a different request.
  // The identity is the host array's, the same side `overhead` and `idless` come
  // from: freshness asks whether the entry describes the rows in front of this
  // turn, and only the host array is the next turn's host array. `measure(sent)`
  // stays what it is — a description of the request actually dispatched.
  // The daemon reads `measured` as the caller's own evidence of pressure
  // (`Session::pressure_reached`), so this is both about the field staying true to
  // the array it travels with and about a size the daemon acts on: a request over
  // the target is pressured even when the daemon's projection sits under the band.
  const body = bodies.has(messages) && bodyOf(messages) !== undefined ? (bodyOf(messages) as string) : serialiseBody(messages)
  if (PROTO_VERIFY && body !== serialiseBody(messages)) throw new Error("proto: body drifted")
  const identity = contentIdentity(messages, body)
  const served = deps.measured?.get(sessionID)
  const serveFresh =
    served !== undefined && served.overhead === overhead.chars && served.idless === carried && served.ids === identity
  if (served !== undefined && !serveFresh) deps.measured?.delete(sessionID)
  /** Whether a dispatched array fits the window with its answer: the gate a projection passes before it is sent. */
  const fitsArray = (array: ReadonlyArray<Message>): boolean => {
    const view = decideSize(budget, count(array), settings.size_gate)
    if (!view.ok) return false
    if (!roomFor(view.est + overheadTokens).ok) return false
    return attribution(hostStructure, validateStructure(array)).origin !== "projection"
  }
  const lastSent = detachedOf(deps).sent.get(sessionID)
  /** What this request would have held without the fold it reports: the last request's size plus
   * the rows that arrived since. The host's own array is every row ever sent, folded or not, so
   * its size is the answer only when nothing was sent before. */
  const sizeBefore = (): number =>
    lastSent === undefined || lastSent.rows > messages.length
      ? count(messages).est
      : lastSent.est + (lastSent.rows === messages.length ? 0 : count(messages.slice(lastSent.rows)).est)
  const rememberSent = (sent: ReadonlyArray<Message>): void => {
    const map = detachedOf(deps).sent
    const est = count(sent).est
    if (Number.isFinite(est)) rememberSession(deps, map, sessionID, { est, rows: messages.length })
    else map.delete(sessionID)
  }
  /** The host's own rows, as an exit that sends them unchanged dispatches them. */
  const hostView = { entries: [] as ProjectionEntry[], messages }
  /** Records one dispatch: its array, and the view the provider now holds when the exit states it. */
  const record = (sent: ReadonlyArray<Message>, view?: { entries: ReadonlyArray<ProjectionEntry>; messages: ReadonlyArray<Message> }): void => {
    rememberSent(sent)
    noteSent(deps, sessionID, view, event, key, fitsArray)
    // The request as the host is handed it: its JSON in UTF-8 bytes, and the characters outside the
    // list. The host's step events for it are paired with this note (plugin/usage-watch.ts).
    const body = bodyOf(sent)
    if (body !== undefined) {
      deps.usage?.noteDispatch(sessionID, {
        key,
        bytes: new TextEncoder().encode(body).length + overhead.chars,
        media: (count(sent).media ?? 0) > 0,
      })
    }
    if (deps.measured === undefined) return
    try {
      writeSession(deps.measured, sessionID, { ...measureWithBody(sent, bodyOf(sent), partsOf.get(sent)), overhead: overhead.chars, idless: carried, ids: identity })
    } catch {
      // An array the measurement cannot walk is not a measurement; leaving the
      // previous entry would be worse than having none.
      deps.measured.delete(sessionID)
    }
  }

  // C5 (c): a fold whose commit was never answered. This attempt's first action is
  // the reconciling sync, and until it is answered nothing is admitted and no new
  // move is prepared — the journal may already hold that fold.
  const lost = lostCommits(deps)

  // Only a validated array from the current sync may use the remaining
  // answer reserve. Never relax the size policy, margin or output floor.
  let confirmed = messages
  // `want` is the answer room to aim for, above the floor every request keeps. A dispatch that cannot
  // reach it runs again with none, so aiming high never holds back a request the floor would let go.
  // `lookups` carries the time bound and the rows already confirmed into that second pass.
  const dispatchAfterRecovery = async (
    cause: string,
    want = 0,
    lookups: { until?: number; readonly rows: Map<string, number | null> } = { rows: new Map() },
  ): Promise<boolean> => {
    // A model whose whole answer is smaller than `want` can only be asked for that much.
    const most = want > 0 ? roomFor(0) : undefined
    const least = most?.ok ? Math.min(want, most.maxTokens) : 0
    const roomy = (admittedInput: number): boolean => {
      const room = roomFor(admittedInput)
      return room.ok && room.maxTokens >= least
    }
    const settle = (): Promise<boolean> | false => want > 0 ? dispatchAfterRecovery(cause, 0, lookups) : false
    for (const array of confirmed === messages ? [messages] : [confirmed, messages]) {
      const measured = count(array)
      const gate = decideSize(dispatchBudget, measured, settings.size_gate)
      if (!gate.ok || !roomy(gate.est + overheadTokens) || !setOutputLimit(gate.est + overheadTokens).ok) continue
      event.messages = array
      record(array, array === messages ? hostView : undefined)
      deps.events?.append("admission", sessionID, {
        tier: gate.tier, est: gate.est, upper: measured.upper, budget: dispatchBudget,
        planning_budget: budget, model: key, messages: array.length,
        dispatch: array === messages ? "host" : "projection", blocked_ms: blocked.ms,
        reason: cause, fold_token: lost.get(sessionID)?.fold_token ?? null,
      })
      return true
    }
    // D2 changes only the payload in the outgoing copy. A row is eligible
    // only if the daemon returns its original text under an explicit handle.
    // The event log is not a precondition: without one the shortening still
    // rescues the request, its uses simply have nowhere to be persisted. With
    // one, the admission below must reach it before the shortened copy is
    // dispatched (the persist-before-dispatch contract of group-shortening.ts).
    // A wait-limit cut is needed within the limit, so its lookups are bounded by it too.
    const until = lookups.until ??= Date.now() + Math.min(settings.turn_work_budget_ms, settings.daemon_request_timeout_ms, cause === "wait_limit" ? deps.waitLimitMs ?? Infinity : Infinity)
    const lookUp = async (id: string, original: string): Promise<number | null> => {
      const index = messages.findIndex((m) => m.content?.some((part) => part.type === "tool-result" && part.id === id))
      const names = [id]
      if (index >= 0) {
        const owner = messages.find((m) => m.content?.some((part) => part.type === "tool-call" && part.id === id))
        if (owner?.id) names.push(owner.id)
        // A position is only a lookup hint. Never trust it without the body.
        names.push(`row:${index + 1}`)
      }
      for (const handle of names) {
        const remaining = until - Date.now()
        if (remaining <= 0) return null
        const reply = await deps.backend.call({ verb: "expand", session: sessionID, handle, depth: "full" }, remaining) as {
          ok?: boolean; items?: { handle?: string; text?: string }[]
        }
        const item = reply.items?.[0]
        const match = /^row:(\d+)$/.exec(item?.handle ?? "")
        // The row a `row:` handle names is the row its answer must carry: a
        // reply naming another row is not evidence for this one, however well
        // its text matches. Shortening is load-bearing for the irreducible
        // cause, so the namespace must not mix.
        const wanted = /^row:(\d+)$/.exec(handle)
        // Completed tool content is rendered as JSON inside the row.
        if (reply.ok === true && match && (wanted === null || Number(match[1]) === Number(wanted[1])) && typeof item?.text === "string" &&
          (item.text.includes(original) || item.text.includes(JSON.stringify(original)))) return Number(match[1])
      }
      return null
    }
    const resolveRow = async (id: string, original: string): Promise<number | null> => {
      // Parts of one message share its id, so the text is part of the key.
      const at = `${id}\n${original}`
      const known = lookups.rows.get(at)
      if (known !== undefined) return known
      const row = await lookUp(id, original)
      lookups.rows.set(at, row)
      return row
    }
    // Only a wait-limit cut uses the smaller row size and the newest-first order. An
    // `irreducible` refusal — the daemon has no fold left — gets the smaller row size
    // too: shortening is its last resort, and the 40,000-character summary threshold
    // would leave it nothing to shorten. It keeps the oldest-first order, though:
    // seenNewestFirst only considers messages before the last assistant message, and
    // the burst that made the request irreducible may have no later assistant message
    // at all. Every other cause is unchanged.
    const waitCut = cause === "wait_limit"
    const smallRow = waitCut || cause === "irreducible"
    const cut = await shortenToolResults(confirmed, resolveRow, (candidate) => {
      const gate = decideSize(dispatchBudget, count(candidate), settings.size_gate)
      return gate.ok && roomy(gate.est + overheadTokens)
    }, (text) => estimateChars(text.length, calibration.ratio), smallRow ? { ...settings, summary_row_chars: WAIT_LIMIT_ROW_CHARS } : settings, { seenNewestFirst: waitCut })
    if (!cut.uses.length || !validateStructure(cut.messages).ok) return settle()
    const measured = count(cut.messages)
    const gate = decideSize(dispatchBudget, measured, settings.size_gate)
    if (!gate.ok || !roomy(gate.est + overheadTokens) || !setOutputLimit(gate.est + overheadTokens).ok) return settle()
    // Persist before dispatch AND before any local mutation: the shortened
    // copy replaces originals the daemon must be able to name again from the
    // log, so an append that states it failed (`false`; a log-shaped stub
    // that answers nothing counts as kept) refuses the shortened dispatch
    // with the request exactly as it arrived — event.messages unmutated,
    // nothing recorded — rather than sending uses nobody recorded, or
    // settling into a second attempt against polluted state. Without an
    // event log there is nothing to persist to, and the rescue still goes out.
    const persisted = deps.events?.append("admission", sessionID, {
      tier: gate.tier, est: gate.est, upper: measured.upper, budget: dispatchBudget,
      model: key, messages: cut.messages.length, dispatch: "projection", blocked_ms: blocked.ms,
      reason: cause, fold_token: lost.get(sessionID)?.fold_token ?? null,
      shorteningUses: cut.uses.map(use => ({ ...use, markerPresent: true, retrievalPresent: true })),
    })
    if (persisted === false) return false
    event.messages = cut.messages
    record(cut.messages)
    return true
  }

  // P6: the host runs this hook again for a transport retry with a byte-identical
  // body (WP1a p6). Admission here is per-request, so the second invocation must
  // not reach the daemon: a second sync would be a second move against state the
  // first invocation already committed. The memo holds the array that was
  // dispatched, and replaying it re-checks it against the same budget.
  //
  // An unconfirmed commit disables the memo: the remembered array was admitted on a
  // projection whose daemon state is now unknown, so replaying it would rest on the
  // one thing this attempt may not trust.
  const requestKey = preparedKey(sessionID, body, key, event)
  //
  // Only the last request of a session is remembered. Any other one in between means that the
  // history moved, and the daemon with it, so even a body seen before is a new question.
  const last = deps.requests?.get(sessionID)
  if (last !== undefined && last.key !== requestKey) deps.requests?.delete(sessionID)
  const remembered = last?.key === requestKey && lost.get(sessionID) === undefined ? last.dispatched : undefined
  if (remembered !== undefined) {
    const replayCount = count(remembered)
    const replay = decideSize(dispatchBudget, replayCount, settings.size_gate)
    if (replay.ok) {
      const answer = setOutputLimit(replay.est + overheadTokens)
      if (answer.ok) {
        event.messages = remembered
        record(remembered)
        // A replay dispatches an array, so it is an admission like every other
        // dispatch: without this line the record showed no turn at all for a
        // request the host did send, and the measurement cache still described
        // whatever went out last. Same shape as the other arms; `dispatch:
        // "replay"` and `replay: true` say which arm wrote it, because this one
        // rested on a memo rather than on a move made in this attempt.
        deps.events?.append("admission", sessionID, {
          tier: replay.tier,
          est: replay.est,
          upper: replayCount.upper,
          budget,
          model: key,
          messages: remembered.length,
          removed: Math.max(0, messages.length - remembered.length),
          dispatch: "replay",
          replay: true,
          blocked_ms: blocked.ms,
        })
        info(
          `replayed the decision for an identical request: ${replay.tier} tier, ` +
            `${replay.est} estimated tokens against a ${budget}-token budget`,
        )
        return
      }
    }
    log("an identical request was remembered but no longer admits; asking the daemon again")
  }

  // The daemon must plan over the exact array the projection is applied to.
  // ctx.session.context() can omit or re-id rows the host request still carries,
  // which leaves a summary anchor unplaceable and refuses the whole projection.
  const rows = rowsOf(messages)
  // Perf prototype: `{"id","type","raw"}` per row, with `raw` the message's own
  // serialisation, joined once; only when every message is an object, so the row
  // text is byte-identical to what `JSON.stringify` writes for `rowsOf`.
  let rowsText: string | undefined
  let rowTexts: string[] | undefined
  if (messages.every((message) => message !== null && typeof message === "object")) {
    try {
      const texts = messageTexts ?? messages.map((message) => JSON.stringify(message) as string)
      rowTexts = rows.map((row, at) => `{"id":${JSON.stringify(row.id)},"type":${JSON.stringify(row.type)},"raw":${texts[at]}}`)
      rowsText = "[" + rowTexts.join(",") + "]"
      if (rows.some((row, at) => row.raw !== messages[at] || typeof texts[at] !== "string")) {
        rowsText = undefined
        rowTexts = undefined
      }
    } catch {
      rowsText = undefined
    }
  }
  if (rows.length === 0) {
    // C5: an empty history gives the daemon nothing to fold, so no sync is sent —
    // but the host's own array can still be larger than the window, and no other
    // party in this hook would stop it. The gate that guards the fail-open path
    // guards this one too: the array must fit and the answer must keep its floor,
    // or the turn is refused here with the reason stated.
    const verdict = decideSize(dispatchBudget, hostCount, settings.size_gate)
    if (!verdict.ok) {
      const refusal = new Refusal(
        "over_budget",
        `the session has no rows to fold and the host's own request is ${verdict.evidence.deciding} tokens ` +
          `against a ${budget}-token message budget; there is no history here for the daemon to move, so the ` +
          `turn is refused rather than dispatched`,
        { ...verdict.evidence, rows: 0, messages: messages.length },
      )
      log(refusal.message)
      throw refusal
    }
    const answer = setOutputLimit(verdict.est + overheadTokens)
    if (!answer.ok) {
      const refusal = new Refusal(
        "over_budget",
        `the session has no rows to fold and the request fits the message budget at ${verdict.est} tokens, but ` +
          `the answer would be left under its ${settings.output_floor_tokens}-token floor by ${answer.need} ` +
          `tokens; there is no history here to move, so the turn is refused rather than dispatched`,
        { budget, est: verdict.est, need: answer.need, rows: 0, messages: messages.length },
      )
      log(refusal.message)
      throw refusal
    }
    // The turn is dispatched, so the record says so: the same shape the folding
    // arms write, with the reason this path took. `removed: 0` is not an omission —
    // nothing was removed, because there was nothing to fold.
    deps.events?.append("admission", sessionID, {
      tier: verdict.tier,
      est: verdict.est,
      upper: hostCount.upper,
      budget,
      model: key,
      messages: messages.length,
      removed: 0,
      dispatch: "host",
      reason: "no rows to fold",
      blocked_ms: blocked.ms,
    })
    return
  }

  let deficit = 0
  /** The previous daemon answer's signature, absent until there is one. `undefined` and
   * `""` both mean "nothing to compare", which is why this is not `string`. */
  let previousSignature: string | undefined = undefined
  let folds = 0
  let moves = 0
  /** Folds whose commit the daemon acknowledged in this attempt, reconciliation
   * included. C5: this is what a `not_converged` refusal reports as progress. */
  let commits = 0
  /** Commits of this attempt that a background fold made and this turn waited for. Their rows are the owed
   * notice's, so the notice does not count them a second time. */
  let backgroundCommits = 0
  /** Handles of the summaries this attempt's commits wrote, in commit order. The
   * turn's notice names them; a turn that folded nothing leaves this empty and
   * emits nothing. */
  const committedBlocks: string[] = []
  /** Rows the summaries this attempt committed stand for — the figure the notice
   * and the model's account report. Zero until a commit lands. */
  let foldedRows = 0
  let lastFailure: Failure | undefined
  let emptyDegraded = false
  /** What the daemon said it was willing to do next, and why its digests were
   * taken — both reported as they arrived, neither interpreted here. */
  let offer: ReadonlyArray<Record<string, unknown>> = []
  let digests: string[] = []
  /** Whether a floor-ladder reply this attempt offered a non-fold (shortening)
   * move. Refusals then report that step as offered/followed, never as untried. */
  let shorteningOffered = false
  /** Whether a further offered fold could not run because max_folds_per_turn was
   * reached. Kept separately from folds tried so a refusal can say the fold step
   * was skipped due to the limit rather than merely tried and insufficient. */
  let foldLimitSkipped = false
  /** Spans the summariser already spent a move on this attempt, how many sections
   * the proposal that spent each one asked its answer for, and whether that attempt
   * failed: a failure is not a retry licence, so the same span is not proposed to it
   * twice in one turn.
   *
   * The one exception is the daemon's, not a retry of this hook's. A refused batch
   * falls back to exactly the single-summary fold the frozen daemon offers over the
   * same rows (`project/src/main.rs:4241-4313`), and a batch's `sources` are its
   * units' ids in span order, so the fallback carries the very key the batch spent.
   * A guard that refused it by key alone would make the daemon's fallback
   * unreachable in every turn this hook drives, and the span would then never be
   * stood down either, because the single fold is the answer that is recorded. So
   * the value is what spent the key, and `mayTake` admits that one transition. */
  const tried = new Map<
    string,
    { readonly sections: number; readonly failed: boolean; readonly transient?: boolean; readonly retries?: number; readonly attempts?: number }
  >()
  /** Whether the fold a reply offers may be taken. A batch that FAILED may hand its
   * key to the daemon's single-summary fallback once; the retake is recorded under
   * the one-section count its own offer carried, so a further single offer — or a
   * re-cut batch — meets a spent key and is refused exactly as before.
   *
   * A batch that committed is progress, not a licence. The rows it stood for are no
   * longer rows a further fold would replace, so an offer over the same key after it
   * is a stale re-proposal: taking it would buy a model call for a commit the daemon
   * must refuse, and every other repeat of a committed key is refused here already. */
  const mayTake = (key: string, sections: number): boolean => {
    const spent = tried.get(key)
    if (spent === undefined) return true
    // Path 5: a transient failure (429/500/transport) is retryable on the same span
    // while the bounded retry count lasts; deterministic failures stay spent.
    if (spent.transient === true && !spent.failed) return sections <= spent.sections
    return spent.failed && spent.sections >= 2 && sections <= 1
  }
  const hasFoldSlot = (key: string) => {
    const prior = tried.get(key)
    return folds < settings.max_folds_per_turn || (prior?.transient === true && !prior.failed)
  }
  /** C5: a failed model move does not end the turn by itself — one model-free move
   * may still be taken. This flag exempts the move that follows each failed model
   * move from the budget check, and is consumed by the iteration that uses it.
   * Every abandonment re-arms it, which is bounded in practice by
   * `max_folds_per_turn`: a model move that is not taken cannot fail. */
  let grace = false
  let deadline = Date.now() + settings.turn_work_budget_ms
  /** Time awaited for a summary worker is the worker's time, not this turn's spend:
   * delaying the deadline by the same interval keeps the budget an active-turn bound. */
  const awaitWorker = async <T>(work: Promise<T>): Promise<T> => {
    const started = Date.now()
    try {
      return await work
    } finally {
      const waited = Date.now() - started
      deadline += waited
      blocked.ms += waited
    }
  }
  /** Set at the turn's first wait for a summary: the wait limit counts from there, for every wait of the turn together. */
  let waitUntil: number | undefined
  /** Waits for `work` up to the wait limit. `undefined` means the limit passed first, and the work goes on in the
   * background. A token that has already passed the limit is not waited for again. With the limit off, the wait is
   * as it was. */
  const withinLimit = async <T>(token: string, work: Promise<T>): Promise<{ value: T } | undefined> => {
    const limitMs = deps.waitLimitMs ?? 0
    if (limitMs <= 0) return { value: await awaitWorker(work) }
    if (detachedOf(deps).capped.get(sessionID) === token) return undefined
    const clock = deps.clock ?? systemClock
    waitUntil ??= clock.now() + limitMs
    const alarm = alarmOf(deps, Math.max(0, waitUntil - clock.now()))
    const reached = await awaitWorker(Promise.race([work.then((value) => ({ value })), alarm.due.then(() => undefined)]))
    alarm.cancel()
    if (reached !== undefined) return reached
    rememberSession(deps, detachedOf(deps).capped, sessionID, token)
    return undefined
  }
  /** The limit passed before the turn was sent: send what can be sent, as the wait limit's own dispatch. True when a
   * request was sent. */
  const sendAtLimit = async (token: string): Promise<boolean> => {
    const sent = await dispatchAfterRecovery("wait_limit", deps.waitLimitAnswerTokens ?? 0)
    deps.events?.append("wait_limit", sessionID, {
      fold: token, sent, limit_ms: deps.waitLimitMs ?? 0, blocked_ms: blocked.ms,
      answer_tokens: sent ? answerRoom : null,
    })
    return sent
  }
  /** The closest wire deficit seen so far, and how many commits have been observed here.
   * A reply that moves closer to the window, commits work, or leaves model-free work
   * is progress; the deadline cannot refuse it while the bounded loop still admits it. */
  let closestDeficit: number | undefined = undefined
  let seenCommits = 0
  // A backstop, not a state: every daemon-side move must strictly reduce the
  // request or the loop's own repeat-detection stops it, so this bound is only
  // reached by a daemon that keeps offering re-proposable work without progress.
  const maxMoves = settings.max_folds_per_turn + rows.length + 8

  /** Buy the fold a reply offers and account for it, or refuse a lost commit.
   *
   * Two arms take a model move — the one whose input the gate refused, and the one
   * whose input it admitted while the answer was under its floor — and both do the
   * same five things: spend a fold, remember the span, ask the summariser, count the
   * commit, and record a commit whose reply never arrived. Written once here so the
   * bookkeeping cannot drift between them. Each arm keeps its own preconditions and
   * its own sentence for a lost commit, because what the turn is short of differs.
   */
  /** Path 5: file an abandoned fold. A transient failure stays retryable on the
   * same span up to MAX_TRANSIENT_FOLD_RETRIES; a deterministic failure or an
   * exhausted retry budget is spent exactly as before. */
  const recordAbandonedFold = (coverage: FoldCoverage, sections: number, token: string, failure: Failure | undefined): void => {
    const spent = tried.get(coverage.key)
    const transient = failure !== undefined && TRANSIENT_FOLD_FAILURES.has(failure.class)
    const retries = (spent?.retries ?? 0) + (transient ? 1 : 0)
    const retryAllowed = transient && retries <= MAX_TRANSIENT_FOLD_RETRIES
    tried.set(coverage.key, { sections, failed: !retryAllowed, transient, retries, attempts: spent?.attempts ?? 1 })
    grace = true
    if (failure !== undefined) lastFailure = failure
    deps.events?.append("auto_fold", sessionID, {
      fold: token,
      failure_class: failure?.class ?? null,
      retryable: transient,
      retry_allowed: retryAllowed,
      attempts: spent?.attempts ?? 1,
      max_retries: MAX_TRANSIENT_FOLD_RETRIES,
    })
  }

  const dispatchIfFits = async (reason: string, foldToken?: string, detail?: string): Promise<boolean> => {
    for (const array of confirmed === messages ? [messages] : [confirmed, messages]) {
      const measured = count(array)
      const gate = decideSize(dispatchBudget, measured, settings.size_gate)
      if (!gate.ok || !setOutputLimit(gate.est + overheadTokens).ok) continue
      deps.events?.append("auto_fold", sessionID, {
        fold: foldToken ?? null,
        decision: "degraded",
        reason,
        detail: detail ?? null,
        skipped: true,
      })
      event.messages = array
      record(array, array === messages ? hostView : undefined)
      deps.events?.append("admission", sessionID, {
        tier: gate.tier,
        est: gate.est,
        upper: measured.upper,
        budget: dispatchBudget,
        planning_budget: budget,
        model: key,
        messages: array.length,
        dispatch: array === messages ? "host" : "projection",
        blocked_ms: blocked.ms,
        reason,
        fold_token: lost.get(sessionID)?.fold_token ?? null,
      })
      notice.settle()
      log(`skipping fold (${reason}) and continuing turn with ${array === messages ? "host" : "projection"} array`)
      return true
    }
    return false
  }

  const degradeAndDispatch = async (reason: string, foldToken?: string, detail?: string): Promise<boolean> => {
    deps.events?.append("auto_fold", sessionID, {
      fold: foldToken ?? null,
      decision: "degraded",
      reason,
      detail: detail ?? null,
      skipped: true,
    })
    if (await dispatchAfterRecovery(reason)) {
      notice.settle()
      log(`skipping fold (${reason}) and continuing turn with recovered array`)
      return true
    }
    return false
  }

  const takeFold = async (fold: NonNullable<SyncReply["fold"]>, lostMessage: string): Promise<true | void> => {
    // A forced turn never starts a second model call beside a background one: it waits
    // for the running fold and syncs again, which is where that fold's commit shows.
    const running = runningDetached(deps, sessionID)
    if (running !== undefined) {
      running.gate?.open()
      const waited = await withinLimit(running.token, waitForDetached(running))
      if (waited === undefined) {
        // The fold stays in the background; a request that can be sent goes now, and nothing is refused for it.
        if (await sendAtLimit(running.token)) return true
        await awaitWorker(waitForDetached(running))
      }
      return
    }
    // A commit may have lost its reply since the sync that offered this fold was answered. No
    // fold starts over an unresolved commit: the caller's next sync carries the token first.
    if (lost.get(sessionID) !== undefined) return
    // A summary of this very proposal was asked for, and its fold stopped waiting. The answer can
    // still land, so the turn waits for it as long as it would wait for a new call. If it does not
    // come, the proposal is given back, and the next sync offers another.
    const { late } = detachedOf(deps)
    const earlier = late.get(sessionID)
    if (earlier?.fold === fold.token) {
      info(`fold ${fold.token}: its summary was already asked for; the turn waits for that answer`)
      const work = withTimeout(earlier.ended.then(() => true), settings.summariser_timeout_ms, "the earlier answer did not come").catch(() => false)
      const waited = await withinLimit(fold.token, work)
      if (waited === undefined && await sendAtLimit(fold.token)) return true
      const landed = waited !== undefined ? waited.value : await awaitWorker(work)
      if (landed) return
      if (await abandonFold(deps, sessionID, fold.token)) {
        earlier.dropped = true
        if (late.get(sessionID) === earlier) late.delete(sessionID)
        return
      }
      // The proposal may still stand, and its answer may still land, so no call is bought for it.
      // The span is spent for this attempt, which ends the turn if the daemon has nothing else.
      const { key } = foldCoverage(fold)
      tried.set(key, { sections: foldSections(fold), failed: false })
      return
    }
    const coverage = foldCoverage(fold)
    const span = coverage.sources
    const prior = tried.get(coverage.key)
    if (prior?.transient && !prior.failed) {
      await awaitWorker(waitRetry(retryDelay((prior.retries ?? 1) - 1)))
      if (lost.has(sessionID) || runningDetached(deps, sessionID) !== undefined) return
    } else {
      folds++
    }
    // What spent the key, not merely that it was spent: `mayTake` compares the
    // section count and whether the attempt failed. The entry starts as a spend whose
    // attempt has not failed yet — an attempt in flight is spent either way, and the
    // abandoned arm below is what re-files it as the failure the fallback is owed to.
    const sections = foldSections(fold)
    tried.set(coverage.key, { sections, failed: false, retries: prior?.retries ?? 0, attempts: (prior?.attempts ?? 0) + 1 })
    let outcome: FoldOutcome
    const entry = (deps.waitLimitMs ?? 0) > 0 ? startDetachedFold(deps, sessionID, fold, event?.model, rowsOf(messages), coverage, true) : undefined
    if (entry !== undefined) {
      // The fold runs in the background and this turn waits for it up to the wait limit.
      entry.gate?.open()
      const waited = await withinLimit(entry.token, entry.done)
      if (waited === undefined) {
        if (await sendAtLimit(entry.token)) return true
        outcome = await awaitWorker(entry.done)
      } else {
        outcome = waited.value
      }
      if (outcome.result === "committed") backgroundCommits++
    } else {
      outcome = await awaitWorker(foldOnce(
        deps,
        sessionID,
        fold,
        event?.model,
        settings.summariser_timeout_ms,
        notice,
        rowsOf(messages),
      ))
    }
    if (outcome.result === "unresolved") {
      if (await dispatchAfterRecovery("commit_unresolved")) return true
      // C5 (c): `landCommit` wrote the record that makes the next attempt safe; the refusal follows it.
      const refusal = new Refusal("commit_unresolved", lostMessage, {
        fold_token: fold.token,
        span: span.length > 0 ? span : null,
        span_descriptor: coverage.span,
        count: coverage.count,
        code: outcome.code ?? "no_reply",
        blocked_ms: blocked.ms,
        tried_steps: [...tried.keys()].map((key) => `fold span ${key}`),
        why_insufficient:
          `the commit of fold ${fold.token} was not confirmed (${outcome.code ?? "no_reply"}) and ` +
          `the request remains over budget or under its ${settings.output_floor_tokens}-token floor, so no ` +
          `other confirmed move was left to try`,
      })
      log(refusal.message)
      throw refusal
    }
    if (outcome.result === "committed") {
      confirmed = messages
      commits++
    }
    if (outcome.result === "abandoned") {
      // The summariser failed, timed out, wrote nothing or had its answer refused.
      // Transient failures may retry on the same span within the bounded budget;
      // deterministic ones re-file the key as failed so mayTake still admits only
      // the daemon's single-summary fallback.
      recordAbandonedFold(coverage, sections, fold.token, outcome.failure)
      const isEmptySummary = outcome.empty === true || outcome.detail === "the summariser returned empty text"
      const spent = tried.get(coverage.key)
      const isRetryableTransient =
        outcome.failure !== undefined &&
        TRANSIENT_FOLD_FAILURES.has(outcome.failure.class) &&
        (spent?.retries ?? 0) <= MAX_TRANSIENT_FOLD_RETRIES
      const isHttp400OrExhausted500 =
        outcome.failure !== undefined &&
        (outcome.failure.class === "provider.invalid-request" ||
          (TRANSIENT_FOLD_FAILURES.has(outcome.failure.class) && !isRetryableTransient))
      if (isEmptySummary) emptyDegraded = true
      if ((isEmptySummary && sections < 2) || (outcome.failure !== undefined && !isRetryableTransient && !isHttp400OrExhausted500)) {
        if (await dispatchIfFits(
          isEmptySummary ? "empty_summary" : outcome.failure!.class,
          fold.token,
          outcome.detail,
        )) return true
      }
    }
  }

  for (;;) {
    const closer = moves > 0 && closestDeficit !== undefined && deficit < closestDeficit
    const committedNow = commits > seenCommits
    const offeredReduction = offer.some((move) => typeof move?.kind === "string" && move.kind.length > 0)
    if (moves > 0 && (closestDeficit === undefined || deficit < closestDeficit)) closestDeficit = deficit
    seenCommits = commits
    if (
      moves > 0 &&
      !grace &&
      Date.now() >= deadline &&
      deficit > 0 &&
      !closer &&
      !committedNow &&
      !offeredReduction
    ) {
      const shorteningStep =
        shorteningOffered || digests.length > 0
          ? `shortening offered (${digests.join(", ") || "no reason given"}) and followed but still not enough`
          : "shortening not offered"
      const refusal = new Refusal(
        "not_converged",
        `the turn's ${settings.turn_work_budget_ms}ms work budget was spent between moves while the request ` +
          `is still ${deficit} tokens over target; ${commits} move(s) were committed this attempt, the committed ` +
          `state is durable and the next attempt resumes from it; steps tried: folds started ${folds}, ` +
          `committed ${commits}; ${shorteningStep}; the daemon offers no further fold or shortening move for ` +
          `the remaining ${deficit} tokens, so another move would not be enough`,
        { progress: { commits, folds, moves }, remaining: { deficit }, offered: offer, digests, blocked_ms: blocked.ms },
      )
      if (await dispatchAfterRecovery(refusal.code)) return
      log(refusal.message)
      throw refusal
    }
    grace = false
    if (moves >= maxMoves) {
      // Only the work budget may produce `not_converged` (C5), so a daemon that
      // keeps consuming moves without progress is an honest `over_budget`: the
      // request is still over and no move this hook can take will change that.
      const refusal = new Refusal(
        "over_budget",
        `${moves} moves produced no admission and the daemon offers no terminal state; the request is still ` +
          `${deficit} tokens over target, so the turn is refused here`,
        {
          progress: { commits, folds, moves },
          deficit,
          offered: offer,
          digests,
          blocked_ms: blocked.ms,
          tried_steps: [...tried.keys()].map((key) => `fold span ${key}`),
          why_insufficient: `${moves} moves were consumed without an admission and the request remains ${deficit} tokens over target`,
        },
      )
      if (await dispatchAfterRecovery(refusal.code)) return
      log(refusal.message)
      throw refusal
    }

    confirmed = messages
    const request: Record<string, unknown> = { verb: "sync", session: sessionID, target_tokens: target, deficit, rows }
    // With the handoff on, the summary call may carry the conversation above it, so the fold can name
    // its rows there instead of quoting them again (`prompt_in_view`).
    if (deps.handoffState !== undefined) request.prompt_in_view = true
    // T8: a caller that already builds this context may name a file whose text
    // rides the head of the request as one augmentation entry. It is read here
    // and nowhere else — never from the environment, never merged from operator
    // settings — so a hook the host built in production cannot be pointed at a
    // file by anything but a caller that supplies this option itself.
    if (deps.options.augmentationFile !== undefined) {
      // The augmentation is optional by construction, so a missing, unreadable
      // or oversized file is skipped rather than failing the sync: the read is
      // capped before it happens so a huge file cannot ride the head of the
      // request, and guarded so nothing it does reaches the turn.
      try {
        const stat = statSync(deps.options.augmentationFile)
        if (stat.isFile() && stat.size <= AUGMENTATION_MAX_BYTES) {
          const beside = readFileSync(deps.options.augmentationFile, "utf8").trim()
          if (beside !== "") request.augmentation = [{ kind: "augmentation", slot: 0, text: beside }]
        }
      } catch {
        // No augmentation this sync; the fold proceeds without it.
      }
    }
    // I1: name the prefix the daemon already holds, when this shim can show it is
    // byte-identical to what it sent, and send only the rows after it.
    let prebuilt = rowsText
    if (rowTexts !== undefined) {
      request.want_base = true
      const base = baseFor(deps.backend, sessionID, rowTexts)
      if (base !== undefined) {
        request.base = { token: base.token, count: base.count }
        request.rows = rows.slice(base.count)
        prebuilt = "[" + rowTexts.slice(base.count).join(",") + "]"
      }
    }
    if (prebuilt !== undefined) Object.defineProperty(request, PREBUILT_ROWS, { value: prebuilt, enumerable: false, configurable: true })
    // F1/O5: no held prefix is claimed, because this hook always sends the complete
    // row list. The daemon reads a claimed prefix as rows it must *prepend* to the
    // ones it is given (`project/src/main.rs:655-695`), so claiming one made every
    // sync from the second turn on carry the whole history twice and the daemon
    // answer `id_gap` — two rows answering to the same host id — which left the
    // session unmanaged for the rest of its life. The pair the daemon publishes is
    // still kept for diagnostics only; it is never echoed, because a claim is only
    // meaningful alongside a suffix of rows and this shim has no prefix fingerprint
    // to trust one to (O5). A suffix-only sync would have to prove which leading
    // rows the daemon still holds; sending everything is the safe half of C10, and
    // the daemon still verifies and journals it exactly as it does an incremental one.
    const heldPair = deps.held?.get(sessionID)
    if (serveFresh && served !== undefined) {
      request.measured = { chars: served.chars, tokens: served.tokens, messages: served.messages }
    }
    // Sizes, not contents: the prompt and the tool schemas are counted here and
    // never cross to the daemon. A turn with neither sends no overhead at all.
    if (overhead.chars > 0) request.overhead = { chars: overhead.chars, system: overhead.system, tools: overhead.tools }

    let reply: SyncReply
    // The unresolved commit the reply's sync carried, which decides the reconciliation below.
    let carried: Unresolved | undefined
    const syncTimeout = deps.daemonTimeoutMs ?? settings.daemon_request_timeout_ms
    const sync = () => capacityCall(
      (timeout) => sendSync(deps, sessionID, request, timeout), syncTimeout,
      Math.min(deadline, Date.now() + FOLD_LEASE_MS),
      (ms) => { blocked.ms += ms },
    )
    try {
      try {
        try {
          ;({ reply, carried } = await sync())
        } catch (error) {
          // I1: the daemon no longer keeps the rows `base` named (a restart, an
          // eviction): the same request goes again with every row, as a full sync.
          if (request.base === undefined || !isDaemonError(error) || error.code !== "resync") throw error
          forgetBase(deps.backend, sessionID)
          delete request.base
          request.rows = rows
          if (rowsText !== undefined) Object.defineProperty(request, PREBUILT_ROWS, { value: rowsText, enumerable: false, configurable: true })
          ;({ reply, carried } = await sync())
        }
      } catch (error) {
        if (!isDaemonError(error) || error.code !== "resync") throw error
        // C10/R11: the daemon's prefix and the one this shim echoed disagree. That is
        // a reconciliation, not a fault, so the pair is dropped and every row goes
        // again in this same turn. A second resync is not something a retry can fix,
        // so it falls through to the unavailable path with its reason intact.
        const pair = heldOf(error.reply)
        deps.held?.delete(sessionID)
        deps.events?.append("resync", sessionID, {
          count: pair?.count ?? null,
          digest: pair?.digest.slice(0, 12) ?? null,
          echoed: heldPair?.count ?? null,
        })
        info(
          `the daemon's held prefix does not match the one sent; sending every row again` +
            (pair !== undefined ? ` (it holds ${pair.count}, digest ${pair.digest.slice(0, 12)})` : ""),
        )
        ;({ reply, carried } = await sync())
      }
      if (carried !== undefined && reply.reconciliation === undefined) {
        throw new Refusal("commit_unresolved", "The sync did not reconcile the outstanding fold.", {
          fold_token: carried.fold_token, span: carried.span ?? null, code: "no_reply",
        })
      }
      rememberBase(deps.backend, sessionID, (reply as { rows_base?: unknown }).rows_base, rowTexts)
      // The daemon states what it now holds; the next sync echoes exactly this.
      const pair = heldOf(reply)
      if (pair !== undefined && deps.held !== undefined) writeSession(deps.held, sessionID, pair)
      else deps.held?.delete(sessionID)
      // T9: the daemon's latest lifetime statement replaces the one before it, and
      // a reply that states none clears it — the expectation travels on the next
      // ledger tool response, never as a turn of its own.
      rememberTrigger(sessionID, expectationOf(reply))
      // The blocks that stand before anything this reply offers is committed.
      if (Array.isArray(reply.projection)) noteCarried(deps, sessionID, reply.projection)
      moves++
    } catch (error) {
      // An overtaken sync or a missing reconciliation leaves the token owed.
      // Only the independently checked host may dispatch in that case.
      if (error instanceof Refusal && (error.code !== "commit_unresolved" || !lost.has(sessionID))) throw error
      const verdict = decideSize(dispatchBudget, hostCount, settings.size_gate)
      const syncCause = isDaemonError(error) ? error.code : error instanceof Refusal ? "no_reply" : "unavailable"
      const unresolved = lost.get(sessionID)
      if (unresolved !== undefined) {
        // Path 4 (D1): an outstanding commit does not itself forbid sending a host
        // array that fits with room for the answer. The obligation stays recorded and
        // the next attempt's sync reconciles it; only a request that cannot be sent
        // within the floor is refused.
        const hostAnswer = verdict.ok ? setOutputLimit(verdict.est + overheadTokens) : undefined
        if (verdict.ok && hostAnswer !== undefined && hostAnswer.ok) {
          deps.events?.append("unmanaged", sessionID, {
            kind: "unreconciled_commit",
            fold_token: unresolved.fold_token,
            code: syncCause,
            reason:
              `the reconciling sync failed (${syncCause}) while fold ${unresolved.fold_token} was outstanding; ` +
              `the fitting host array is dispatched unchanged and the commitment stays recorded for the next reconciliation`,
            tier: verdict.tier,
            est: verdict.est,
            upper: hostCount.upper,
            budget,
            model: key,
            messages: messages.length,
            dispatch: "host",
            blocked_ms: blocked.ms,
          })
          record(messages, hostView)
          log(`left the request untouched, unmanaged: fold ${unresolved.fold_token} reconciliation failed (${syncCause}) and the host array fits`)
          return
        }
        const why = !verdict.ok
          ? `the host array is ${verdict.evidence.deciding} tokens against a ${budget}-token message budget`
          : `dispatching the host array would leave ${hostAnswer?.ok ? 0 : (hostAnswer?.need ?? 0)} tokens under the ${settings.output_floor_tokens}-token answer floor`
        const refusal = new Refusal(
          "daemon_unavailable_over_budget",
          `whether fold ${unresolved.fold_token} landed is unknown, because its commit got no clear answer, and the ` +
            `reconciling sync failed too (${syncCause}); the request cannot be sent within its floor, so it is ` +
            `refused here and the record stays outstanding for the next attempt`,
          {
            code: syncCause,
            fold_token: unresolved.fold_token,
            span: unresolved.span ?? null,
            outstanding: true,
            budget,
            blocked_ms: blocked.ms,
            tried_steps: [`reconciling sync carrying commit token ${unresolved.fold_token}`],
            why_insufficient: why,
          },
        )
        log(refusal.message)
        throw refusal
      }
      // Fail-open is narrowed: the host's own array may still be dispatchable, but
      // only if it passes the gate on its own. Silence is not permission to send an
      // over-budget request.
      if (verdict.ok) {
        const answer = setOutputLimit(verdict.est + overheadTokens)
        if (!answer.ok) {
          const refusal = new Refusal(
            "daemon_unavailable_over_budget",
            `the daemon could not be asked and the host's own request leaves the answer ` +
              `under its ${settings.output_floor_tokens}-token floor; this turn is refused here`,
            {
              code: syncCause,
              budget,
              blocked_ms: blocked.ms,
              tried_steps: [`unmanaged host admission after daemon failure (${syncCause})`],
              why_insufficient: `the host array fits at ${verdict.est} tokens but dispatching it leaves the answer ${answer.ok ? 0 : answer.need} tokens under the ${settings.output_floor_tokens}-token floor`,
            },
          )
          log(refusal.message)
          throw refusal
        }
        // The request is dispatched on the host's own admission and nothing about it
        // is managed: no fold, no checkpoint, no measurement, no reconciliation. That
        // is an unmanaged turn, so it is recorded as one — an `admission` line here
        // would put a turn the daemon never saw in the same column as the turns it
        // decided, which is exactly the reading O1/O2/O6 exist to prevent.
        const cause = isDaemonError(error) ? error.code : "unavailable"
        deps.events?.append("unmanaged", sessionID, {
          tier: verdict.tier,
          est: verdict.est,
          upper: hostCount.upper,
          budget,
          model: key,
          messages: messages.length,
          dispatch: "host",
          cause,
          reason: `the daemon could not be asked (${cause}); the array passed the gate on its own`,
        })
        record(messages, hostView)
        log("left the request untouched, unmanaged: the daemon could not be asked")
        return
      }
      const code = isDaemonError(error) ? error.code : "unavailable"
      // The refusal states the same three numbers the gate used — the message
      // tokens, the prompt and tool-schema tokens, and the window they are
      // measured against — because an operator reading the log has nothing else
      // to go on once the daemon is silent. The window is the host's, not this
      // hook's: it is the limit the budget was derived from.
      const demanded = verdict.ok ? 0 : verdict.evidence.est
      const refusal = new Refusal(
        "daemon_unavailable_over_budget",
        `the request is ${demanded + overheadTokens} tokens (${demanded} in messages and ${overheadTokens} in ` +
          `the prompt and tool schemas) against a ${limit}-token window; the daemon could not be asked ` +
          `and offered no further move, so dispatching it would spend a failed turn ` +
          `this hook cannot repair`,
        {
          code,
          budget,
          window: limit,
          est: verdict.ok ? null : verdict.evidence.est,
          upper: verdict.ok ? null : verdict.evidence.upper,
          blocked_ms: blocked.ms,
          tried_steps: [`unmanaged host admission after daemon failure (${code})`],
          why_insufficient:
            `the host array is ${verdict.evidence.deciding} tokens against a ${budget}-token ` +
            `message budget (${demanded} in messages and ${overheadTokens} in the prompt and tool schemas) and the daemon could not be asked (${code})`,
        },
      )
      if (isDaemonError(error) && error.code === "state_dir_locked") {
        log(`managing nothing: another daemon holds ${resolveStateDir(options.stateDir, deps.ctx)}`)
      }
      log(refusal.message)
      throw refusal
    }

    // The reconciliation below is for the commit this reply's sync carried, not for any read before it was sent.
    const pending = carried

    offer = Array.isArray(reply.moves) ? (reply.moves as ReadonlyArray<Record<string, unknown>>) : []
    const reasons = digestReasons(offer)
    if (reasons.length > 0) {
      // C5 emergency ladder: the reason is the daemon's and is recorded, not
      // chosen. An absent reason stays absent rather than becoming "necessity".
      digests = [...new Set([...digests, ...reasons])]
      info(`the daemon's next digest move is ${reasons.join(" and ")}`)
    }

    if (pending !== undefined && reply.reconciliation !== undefined) {
      const reconciliation = reply.reconciliation
      const confirmed = pending
      lost.delete(sessionID)
      if (reconciliation.applied === true) {
        commits++
        info(`fold ${confirmed.fold_token} landed before its reply was lost; the previous attempt's progress is confirmed`)
      } else if (reconciliation.applied === false) {
        info(`fold ${confirmed.fold_token} did not land; the span is re-proposed`)
      } else {
        // The projection on this reply is what the daemon holds, whichever way that fold went.
        info(`the daemon no longer knows whether fold ${confirmed.fold_token} landed; the turn goes on from what it holds now`)
      }
    }

    // F2: a terminal is a statement about the daemon's planning, not a verdict on the
    // request. The daemon says `not_converged`/`irreducible` when it is over target
    // and proposes nothing (`project/src/main.rs:1748-1786`), which does not mean the
    // array the shim can dispatch is too large — with F1/N1 fixed the host's own array
    // often already fits. So the terminal is carried past materialisation and the size
    // gate, and only decides a refusal when the array this turn can actually dispatch
    // does not fit. `within` is not a stop either: the array still has to measure.
    const stop = reply.terminal !== undefined && reply.terminal.kind !== "within" ? reply.terminal : undefined
    /** The terminal, plus the gate that also failed, when one did. Called only from an
     * arm that has already measured the array and found it does not fit; without a
     * terminal it is never reached, so the arms that call it keep their own refusal. */
    const refuseTerminal = (gate: string): never => {
      const refusal = terminalRefusal(
        stop as NonNullable<SyncReply["terminal"]>,
        lastFailure,
        { progress: { commits, folds, moves }, digests },
        gate,
      )
      log(refusal.message)
      throw refusal
    }

    /** N7/m04377: the model's account of a projection this attempt produced.
     *
     * The chat notice and the `notice` event exist for the human and for the log;
     * the array the provider receives had no description of the fold that shaped
     * it, so an agent could see its transcript shrink with nothing saying why. The
     * account rides inside the envelope as its own line (the operator-owned notice
     * is untouched), states the rows removed and both estimates, and is placed only
     * when this attempt actually committed a summary — a projection the daemon sent
     * without a fold behind it gets none, so there is no per-sync text.
     *
     * The estimate is measured on the placed array, so it counts the envelope and
     * the account itself: it is what the provider will bill, not what the rows
     * weighed before either was written. */
    const accounted = (projection: ReadonlyArray<ProjectionEntry>): ProjectionEntry[] => {
      // Item 3: deterministic projection text — emit no volatile per-turn account
      // line so a primed prefix is byte-identical to what the foreground sends.
      return enveloped(projection, undefined, settings.shared_guidance === 1)
    }

    const entries = accounted(Array.isArray(reply.projection) ? reply.projection : [])
    let final = messages
    if (entries.length > 0) {
      // FCT-8.10: the placement's registry is this session's own map, keyed by
      // `sessionID` — the same key execute resolves. Without a sessionID the
      // placement is skipped whole and the summary keeps the baseline
      // rendering; a pair is never written under any other key.
      final = applyProjection(
        messages,
        entries,
        summaryToolOn && deps.summaryToolRegistry !== undefined && sessionID.length > 0
          ? {
              registry: summaryToolRegistryFor(deps.summaryToolRegistry, sessionID),
              registered: deps.summaryToolRegistered === true,
              declared: summaryToolDeclaredNow,
            }
          : undefined,
      )
      if (final === (messages as unknown)) {
        // The shim refuses a projection it cannot materialise without guessing. The
        // request is then the host's own, which is larger than the daemon advised;
        // it is gated on its own size rather than dispatched hopefully.
        log("the daemon's projection could not be materialised; the host's own request is gated instead")
        const verdict = decideSize(dispatchBudget, hostCount, settings.size_gate)
        if (!verdict.ok) {
          const refusal = new Refusal(
            "projection_invalid_over_budget",
            `the projection could not be materialised and the host's own request is ${verdict.evidence.deciding} tokens ` +
              `against a ${budget}-token budget; the turn is refused here`,
            verdict.evidence,
          )
          log(refusal.message)
          throw refusal
        }
        const answer = setOutputLimit(verdict.est + overheadTokens)
        if (!answer.ok) {
          // The host's array fits the message budget but the answer would be cut at the
          // floor. This is a different refusal from the one above and says so: the size
          // is admitted and the room is not, which is the same pair the no-rows path
          // reports.
          const refusal = new Refusal(
            "projection_invalid_over_budget",
            `the projection could not be materialised and the host's own request fits the message budget at ` +
              `${verdict.est} tokens, but the answer would be left under its ${settings.output_floor_tokens}-token ` +
              `floor by ${answer.need} tokens; the turn is refused here`,
            {
              budget,
              est: verdict.est,
              upper: hostCount.upper,
              need: answer.need,
              room: answer.room,
              messages: messages.length,
            },
          )
          log(refusal.message)
          throw refusal
        }
        deps.events?.append("admission", sessionID, {
          tier: verdict.tier,
          est: verdict.est,
          upper: hostCount.upper,
          budget,
          model: key,
          messages: messages.length,
          dispatch: "host",
          blocked_ms: blocked.ms,
        })
        record(messages, hostView)
        info(`dispatching the host's own request: ${verdict.tier} tier, ${verdict.est} tokens`)
        return
      }
    }

    const finalStructure = validateStructure(final)
    const origin = attribution(hostStructure, finalStructure)
    if (origin.origin === "projection") {
      // A projection may only break what it built. Discard it, and gate the host's
      // array alone: valid and within budget means the host's request is dispatched
      // unchanged; otherwise the turn is refused rather than sent at a size the
      // daemon never measured.
      log(`the projection introduced a structural violation (${violationsDetail(origin.introduced)}); discarding it`)
      const verdict = decideSize(dispatchBudget, hostCount, settings.size_gate)
      if (!verdict.ok) {
        const refusal = new Refusal(
          "projection_invalid_over_budget",
          `the projection broke the request's tool grammar and the host's own array is ` +
            `${verdict.evidence.deciding} tokens against a ${budget}-token budget; the turn is refused here`,
          { introduced: origin.introduced, ...verdict.evidence },
        )
        log(refusal.message)
        throw refusal
      }
      const answer = setOutputLimit(verdict.est + overheadTokens)
      if (!answer.ok) {
        // Same split as the unmaterialisable site above: the host's array is within the
        // message budget and the answer is not, and the refusal says which.
        const refusal = new Refusal(
          "projection_invalid_over_budget",
          `the projection broke the request's tool grammar and the host's own array fits the message budget at ` +
            `${verdict.est} tokens, but the answer would be left under its ${settings.output_floor_tokens}-token ` +
            `floor by ${answer.need} tokens; the turn is refused here`,
          {
            introduced: origin.introduced,
            budget,
            est: verdict.est,
            upper: hostCount.upper,
            need: answer.need,
            room: answer.room,
            messages: messages.length,
          },
        )
        log(refusal.message)
        throw refusal
      }
      deps.events?.append("admission", sessionID, {
        tier: verdict.tier,
        est: verdict.est,
        upper: hostCount.upper,
        budget,
        model: key,
        messages: messages.length,
        dispatch: "host",
        blocked_ms: blocked.ms,
      })
      record(messages, hostView)
      info(`dispatching the host's own request: ${verdict.tier} tier, ${verdict.est} tokens`)
      return
    }

    if (deps.handoffState !== undefined) {
      // The handoff chooses the array sent: the old projection while a hold stands, else this one.
      final = handoffDispatch(deps, sessionID, {
        messages,
        entries,
        final,
        key,
        event,
        fits: fitsArray,
      })
    }
    confirmed = final
    let finalCount = count(final)
    const verdict = decideSize(budget, finalCount, settings.size_gate)
    if (!verdict.ok && stop !== undefined) {
      if (stop.kind === "summariser_unavailable" || emptyDegraded) {
        if (reply.fold?.token) await abandonFold(deps, sessionID, reply.fold.token)
        if (await degradeAndDispatch(
          stop.kind === "summariser_unavailable" ? "summariser_unavailable" : "empty_summary",
          reply.fold?.token,
          String(stop.error ?? "summariser unavailable"),
        )) return
      } else if (await dispatchAfterRecovery(stop.kind)) return
      // F2: the terminal now has a measured array behind it, and that array does not
      // fit — so the terminal's own reason is the cause, stated with the size that
      // decided it rather than instead of it.
      refuseTerminal(
        `The array this turn could dispatch is ${verdict.evidence.deciding} tokens against a ` +
          `${budget}-token message budget, so no reply the daemon could give would have been dispatched either.`,
      )
    }
    if (verdict.ok) {
      // The admission the turn ends on. It starts as the verdict for the array this
      // iteration materialised and is replaced only by the commit reply's own, below;
      // a separate binding keeps `verdict` `const` so the `ok` arm this block proves
      // stays narrowed for every read after a reassignment would have discarded it.
      let accepted = verdict
      const answer = setOutputLimit(verdict.est + overheadTokens)
      if (answer.ok) {
        // A reply that carries a fold and also fits is a reply that asked for the
        // move: before this attempt has committed anything, buying it inline keeps
        // the commit and the measurement describing the same history step. Once a
        // commit has landed in this attempt, a fitting request dispatches without
        // starting another blocking fold (review point 6).
        if (settings.detached_folds === 1) {
          // Settle wait (`settle_wait`): a background summary from an earlier turn is
          // still running and the arriving step is large, so this turn waits briefly
          // for it to settle rather than dispatching beside it; the settled commit
          // then shows on the re-sync below, and the fold this reply offers is not
          // started over it. The wait shares the turn's wait limit through
          // `withinLimit` — past the limit the token is capped exactly as a forced
          // turn's wait would cap it, and this turn proceeds to the detached start
          // below unchanged. With the limit off there is no settle wait at all: an
          // unbounded wait for a settle is never bought.
          const settling = runningDetached(deps, sessionID)
          const stepTokens = settling !== undefined && settings.settle_wait === 1 ? arrivingStepTokens() : 0
          if (
            settling !== undefined && (deps.waitLimitMs ?? 0) > 0 &&
            stepTokens >= settings.settle_wait_step_tokens
          ) {
            settling.gate?.open()
            const settled = await withinLimit(settling.token, waitForDetached(settling))
            deps.events?.append("settle_wait", sessionID, {
              fold: settling.token,
              step_tokens: stepTokens,
              settled: settled !== undefined,
              limit_ms: deps.waitLimitMs ?? 0,
            })
            if (settled !== undefined) {
              // The commit changed the history under the loop; re-sync against it, as
              // the commit arms below do, instead of dispatching the pre-settle array.
              deficit = deficitOf(messages, reply.tokens)
              previousSignature = undefined
              continue
            }
          }
          // The fold is started and not awaited: this turn dispatches the array it has.
          if (reply.fold !== null && reply.fold !== undefined && folds < settings.max_folds_per_turn) {
            const coverage = foldCoverage(reply.fold)
            const sections = foldSections(reply.fold)
            if (mayTake(coverage.key, sections) && startDetachedFold(deps, sessionID, reply.fold, event?.model, rowsOf(messages), coverage)) {
              folds++
              tried.set(coverage.key, { sections, failed: false })
            }
          }
        } else if (
          commits === 0 && reply.fold !== null && reply.fold !== undefined && folds < settings.max_folds_per_turn &&
          detachedOf(deps).late.get(sessionID)?.fold !== reply.fold.token
        ) {
          const coverage = foldCoverage(reply.fold)
          const spanKey = coverage.key
          const sections = foldSections(reply.fold)
          if (mayTake(spanKey, sections)) {
            folds++
            tried.set(spanKey, { sections, failed: false })
            // The blocks the conversation already has, read before this commit lists its projection.
            const knownBefore = knownBlocks(deps, sessionID)
            // With the wait limit on, the fold runs in the background and this turn waits for it up to the limit.
            // Past the limit the turn dispatches the request it already has, and the commit lands later.
            let outcome: FoldOutcome | undefined
            const entry = (deps.waitLimitMs ?? 0) > 0 ? startDetachedFold(deps, sessionID, reply.fold, event?.model, rowsOf(messages), coverage, true) : undefined
            if (entry !== undefined) {
              entry.gate?.open()
              const waited = await withinLimit(entry.token, entry.done)
              if (waited === undefined) {
                deps.events?.append("wait_limit", sessionID, { fold: entry.token, sent: true, limit_ms: deps.waitLimitMs ?? 0, blocked_ms: blocked.ms, answer_tokens: answerRoom })
              } else {
                if (waited.value.result === "committed") backgroundCommits++
                // The commit's projection is not used here: the turn re-syncs against the history the commit wrote.
                outcome = { ...waited.value, projection: undefined }
              }
            } else {
              outcome = await awaitWorker(foldOnce(
                deps,
                sessionID,
                reply.fold,
                event?.model,
                settings.summariser_timeout_ms,
                notice,
                rowsOf(messages),
              ))
            }
            if (outcome?.result === "unresolved") {
              // Path 4 (D1): an unresolved commit does not refuse a host array that
              // fits the message budget and leaves the answer its floor. The token
              // stays recorded above; the fitting host array is dispatched unchanged.
              const hostView = decideSize(dispatchBudget, hostCount, settings.size_gate)
              const hostAnswer = hostView.ok ? setOutputLimit(hostView.est + overheadTokens) : undefined
              if (hostView.ok && hostAnswer !== undefined && hostAnswer.ok) {
                deps.events?.append("unmanaged", sessionID, {
                  kind: "unreconciled_commit",
                  fold_token: reply.fold.token,
                  code: outcome.code ?? "no_reply",
                  reason:
                    `the commit of fold ${reply.fold.token} could not be confirmed (${outcome.code ?? "no_reply"}); ` +
                    `the fitting host array is dispatched unchanged and the token stays outstanding for the next reconciliation sync`,
                  tier: hostView.tier,
                  est: hostView.est,
                  upper: hostCount.upper,
                  budget,
                  model: key,
                  messages: messages.length,
                  dispatch: "host",
                  blocked_ms: blocked.ms,
                })
                final = messages
                finalCount = hostCount
                accepted = hostView
                info(`left the request untouched, unmanaged: fold ${reply.fold.token} commit is unresolved (${outcome.code ?? "no_reply"})`)
              } else {
                // This projection was confirmed by sync and passed both gates
                // before the optional fold. Never use an unconfirmed commit reply.
                deps.events?.append("unmanaged", sessionID, {
                  kind: "unreconciled_commit", fold_token: reply.fold.token,
                  code: outcome.code ?? "no_reply", dispatch: "projection", blocked_ms: blocked.ms,
                })
              }
            }
            if (outcome?.result === "committed") {
              commits++
              // The sync reply's projection was prepared before the commit, so it
              // describes a history step the daemon has already moved past. The
              // commit reply repeats the projection the commit wrote, and that
              // array is the one to dispatch — it is why the daemon sends it
              // (project/src/main.rs:777-778). A reply that carries none keeps the
              // old rule: re-sync and let the daemon answer against the new
              // history.
              const carried = outcome.projection ?? []
              // The handles this commit's summaries carry, for the turn's notice.
              // Read before the dispatch decision so a commit whose projection then
              // fails a gate still names what it wrote; the notice itself is only
              // emitted on a dispatched array.
              for (const entry of carried) {
                if (!wrapsInEnvelope(entry)) continue
                const handle = checkpointHandle(entry.block)
                if (!knownBefore.has(handle) && !committedBlocks.includes(handle)) committedBlocks.push(handle)
              }
              if (carried.length === 0) {
                // This verdict is the accepting arm and carries no `deficit`; what is
                // still owed is the distance between the request the daemon just measured
                // and the target the next sync is sent with — both in the daemon's
                // chars/4 basis (PROTOCOL-V2 l.31), never an estimator figure.
                deficit = deficitOf(messages, reply.tokens)
                // The commit changed the history under the loop, so the same-signature
                // guard is cleared: the next reply answers a different history.
                previousSignature = undefined
                continue
              }
              // The commit's projection is a different array from the one this
              // iteration materialised, validated and sized, so it passes the same
              // gates here. One that cannot be materialised, introduces a
              // structural violation the host's own array did not have, or does
              // not fit is not dispatched: the turn re-syncs, which is what an
              // absent projection does.
              // The model gets the same account the chat surface and the event log
              // get (m04377): the row count and both estimates, measured on the
              // array the commit actually produced.
              foldedRows += coveredRowsOf(carried.filter((entry) => wrapsInEnvelope(entry) && !knownBefore.has(checkpointHandle(entry.block))))
              const settled = applyProjection(messages, accounted(carried))
              const settledCount = count(settled)
              const settledVerdict = decideSize(budget, settledCount, settings.size_gate)
              const settledOk = settledVerdict.ok ? settledVerdict : null
              const settledRoom = settledOk === null ? null : setOutputLimit(settledOk.est + overheadTokens)
              const settledOrigin = attribution(hostStructure, validateStructure(settled))
              if (
                settled === (messages as unknown) ||
                settledOrigin.origin === "projection" ||
                settledOk === null ||
                settledRoom === null ||
                !settledRoom.ok
              ) {
                log("the commit reply's projection cannot be dispatched here; re-syncing against the history it wrote")
                deficit = deficitOf(messages, reply.tokens)
                // Same reason as the absent-projection arm: the commit moved the
                // history, so the guard must not carry its signature across it.
                previousSignature = undefined
                continue
              }
              final = settled
              finalCount = settledCount
              accepted = settledOk
            }
            if (outcome?.result === "abandoned") {
              // A failed attempt, re-filed so the daemon's single-summary fallback is
              // the one repeat `mayTake` still admits over this key.
              tried.set(spanKey, { sections, failed: true })
              if (outcome.failure !== undefined) lastFailure = outcome.failure
              if (outcome.empty === true || outcome.failure === undefined || !TRANSIENT_FOLD_FAILURES.has(outcome.failure.class)) {
                deps.events?.append("auto_fold", sessionID, {
                  fold: reply.fold.token,
                  decision: "degraded",
                  reason: outcome.empty === true ? "empty_summary" : (outcome.failure?.class ?? "summary_abandoned"),
                  detail: outcome.detail ?? null,
                  skipped: true,
                })
              }
            }
          }
        }
        event.messages = final
        record(final, final === messages ? hostView : handoffOf(deps)?.last.get(sessionID))
        // `dispatch` names the operation that produced the array actually sent. This
        // arm is also reached with no projection applied — no fold, the fold budget
        // spent, the span already tried, the fold abandoned — where `final` is still
        // the host's own array, and a turn that dispatched that array must not claim
        // a projection.
        const dispatched = final === (messages as unknown) ? "host" : "projection"
        deps.events?.append("admission", sessionID, {
          tier: accepted.tier,
          est: accepted.est,
          upper: finalCount.upper,
          budget,
          model: key,
          messages: final.length,
          removed: messages.length - final.length,
          dispatch: dispatched,
          blocked_ms: blocked.ms,
        })
        const owed = dispatched === "projection" ? takeOwedNotice(deps, sessionID, handoffOf(deps)?.last.get(sessionID)?.entries ?? entries) : undefined
        if ((commits > 0 || owed !== undefined) && dispatched === "projection") {
          // The turn's one completion notice: a fold happened, so say what it removed
          // and where the material went. Emitted once per dispatched turn that
          // committed, never per sync — a turn that re-syncs five times and folds once
          // owes one line. Two audiences share the wording: the event log keeps it, and
          // `notify` shows it in the conversation when this evaluation has a chat
          // surface.
          // A background commit that the turn never waited for is named here, once, with the
          // commits this turn made. Its own rows and blocks are the owed ones. While a handoff
          // holds the old view, the request does not carry the block yet and nothing is owed.
          const rows = (foldedRows > 0 ? foldedRows : commits > backgroundCommits ? messages.length - final.length : 0) + (owed?.rows ?? 0) || messages.length - final.length
          const handles = [...new Set([...(owed?.handles ?? []), ...committedBlocks])]
          const before = sizeBefore()
          const text = foldNoticeText({
            sessionID,
            rows,
            before,
            after: finalCount.est,
            handles,
          })
          // This request used the commit, so the turn owes no stop line.
          notice.done()
          deps.events?.append("notice", sessionID, {
            kind: "fold",
            text,
            rows,
            before,
            after: finalCount.est,
            handles,
            shown: deps.notify != null,
          })
          deps.notify?.show(text, sessionID)
          info(text)
        }
        // The bound the next request will be measured against: the same characters
        // charged at the ratio this admission used, plus any media cost.
        //
        // The ratio is the one this turn read at its start. It stands on the provider's
        // counts once `USAGE_MIN_SAMPLES` have come in (plugin/usage-watch.ts pairs each
        // step's count with its request); until then it is the seeded prior
        // (`estimator_prior_tokens_per_char * estimator_safety_factor`).
        const learned = calibration.samples.length >= USAGE_MIN_SAMPLES
        deps.events?.append("calibration", sessionID, {
          model: key,
          kind: calibration.kind,
          ratio: calibration.ratio,
          prior: settings.estimator_prior_tokens_per_char,
          safety_factor: calibration.safetyFactor,
          overflows: calibration.overflows,
          max_overflows: calibration.maxOverflows,
          bound_tokens: finalCount.est,
          untrusted: calibration.kind !== "bounded" && calibration.overflows >= calibration.maxOverflows,
          samples: calibration.samples.length,
          learned,
          reason: learned
            ? "provider token counts"
            : `${calibration.samples.length} of ${USAGE_MIN_SAMPLES} provider token counts so far; the seeded prior holds`,
        })
        if (deps.requests !== undefined) {
          // Bounded, so that the arrays of sessions long gone are not held.
          deps.requests.delete(sessionID)
          deps.requests.set(sessionID, { key: requestKey, dispatched: final })
          while (deps.requests.size > 8) {
            const oldest = deps.requests.keys().next().value
            if (oldest === undefined) break
            deps.requests.delete(oldest)
          }
        }
        info(
          `${accepted.tier} tier: ${accepted.est} estimated tokens` +
            `${accepted.tier === "certain" ? `, ${finalCount.upper} upper bound` : ""} against a ${budget}-token budget`,
        )
        return
      }
      // F10: a floor the window can never reach is not a fold's work. The room
      // `outputLimit` computed is already the best this request could get; the
      // ceiling asks the same question with an empty input, and when that is still
      // under the floor no move the daemon offers can converge — asking anyway
      // burns every move and turns a certain refusal into `not_converged`.
      if (answer.ceiling < settings.output_floor_tokens) {
        // F2: with a terminal in hand, the cause is the terminal's — this gate is what
        // makes the terminal actionable, not a separate diagnosis.
        if (stop !== undefined) {
          if (stop.kind === "summariser_unavailable") {
            if (reply.fold?.token) await abandonFold(deps, sessionID, reply.fold.token)
            if (await degradeAndDispatch("summariser_unavailable", reply.fold?.token, String(stop.error ?? "summariser unavailable"))) return
          }
          refuseTerminal(
            `The answer could not leave its ${settings.output_floor_tokens}-token floor in this window either: ` +
              `the catalogue caps it at ${answer.ceiling} tokens and ${limit} − ${settings.admission_margin} leaves ` +
              `${answer.room} tokens of room, and no fold can raise a ceiling.`,
          )
        }
        const refusal = new Refusal(
          "over_budget",
          `the answer cannot leave its ${settings.output_floor_tokens}-token floor in this window: the catalogue ` +
            `caps the answer at ${answer.ceiling} tokens and ${limit} − ${settings.admission_margin} leaves ` +
            `${answer.room} tokens of room; no fold can raise a ceiling, so this turn is refused instead of asking ` +
            `for moves that cannot converge`,
          {
            cap: answer.ceiling,
            room: answer.room,
            floor: settings.output_floor_tokens,
            context_limit: limit,
            margin: settings.admission_margin,
            est: verdict.est,
            messages: messages.length,
            blocked_ms: blocked.ms,
            tried_steps: ["answer ceiling check against the catalogue cap and admission margin"],
            why_insufficient: `no fold can raise the answer ceiling above ${answer.ceiling} tokens, which is below the ${settings.output_floor_tokens}-token floor`,
          },
        )
        log(refusal.message)
        throw refusal
      }
      // The input fits the message budget but leaves the answer under its floor, so
      // dispatching it would truncate the answer. Treat it as over budget and let the
      // next move make room instead.
      //
      // F-a2-2: the daemon may already have offered that move. A fold lowers the
      // input, and the input is the only thing standing between the answer and its
      // floor, so the offer is bought here instead of being dropped: dropping it
      // re-synced into the same reply, spent the move budget on it and ended the turn
      // in `over_budget` with the fold never run. The refusal below is for the case it
      // is meant for — no fold offered, or none this hook may take.
      const need = Math.max(1, answer.need)
      info(`the answer could not leave its ${settings.output_floor_tokens}-token floor; asking for ${need} more tokens of room`)
      const shortOf = {
        floor: settings.output_floor_tokens,
        need,
        room: answer.room,
        est: verdict.est,
        budget,
        context_limit: limit,
        margin: settings.admission_margin,
        messages: messages.length,
      }
      const shorteningOffer = offer.some((move) => typeof move?.kind === "string" && move.kind !== "fold")
      if (shorteningOffer) shorteningOffered = true
      if (reply.fold !== null && reply.fold !== undefined) {
        const coverage = foldCoverage(reply.fold)
        if (!mayTake(coverage.key, foldSections(reply.fold))) {
          // C5 (a): the same span, bought and spent once already. Taking it again
          // would produce the same failure and buy nothing. The one repeat that is
          // not a retry — the daemon's batch-to-single fallback — is what `mayTake`
          // admits, and it is admitted once. A shortening move the daemon still
          // offers is processed below before this refusal can end the turn.
          if (!shorteningOffer) {
            if (emptyDegraded && await degradeAndDispatch("empty_summary", reply.fold.token)) return
            const refusal = new Refusal(
              "over_budget",
              `the answer is ${need} tokens short of its ${settings.output_floor_tokens}-token floor and the only fold the ` +
                `daemon offers covers the span (${coverage.key}) this attempt already tried (${folds} fold(s) started, ` +
                `${commits} committed) and it was not enough; the input fits at ${verdict.est} tokens and no shortening ` +
                `(digest) move was offered, so no further run is bought and this turn is refused here`,
              {
                ...shortOf,
                span: coverage.sources,
                folds,
                commits,
                digests,
                offered: offer,
                tried: [...tried.keys()],
                blocked_ms: blocked.ms,
                tried_steps: [...tried.keys()].map((key) => `fold span ${key}`),
                why_insufficient:
                  `the only offered fold repeats span ${coverage.key}, which this attempt already spent, and it ` +
                  `did not bring the answer to its ${settings.output_floor_tokens}-token floor` +
                  (lastFailure !== undefined ? ` (last failure: ${lastFailure.class})` : ""),
              },
            )
            log(refusal.message)
            throw refusal
          }
        } else if (hasFoldSlot(coverage.key)) {
          if (await takeFold(
            reply.fold,
            `a commit of fold ${reply.fold.token} was sent and its outcome was not confirmed, so ` +
              `whether it landed is unknown; nothing is admitted on ` +
              `this projection, and the next attempt reconciles it with a sync first`,
          )) return
          deficit = Math.max(deficit, need)
          previousSignature = ""
          continue
        } else {
          // A fold this hook could otherwise take was offered after the attempt
          // reached max_folds_per_turn: it is skipped, not tried, and the refusal
          // below states the limit so the model is not told it was insufficient.
          foldLimitSkipped = true
        }
      }
      // Nothing this hook may take that the floor is waiting for. One model-free move
      // may still lower the measured input, so the daemon gets the sync it would get
      // anyway; a daemon with nothing new to say is refused by the signature check.
      if (shorteningOffer) {
        deficit = Math.max(deficit, need)
        previousSignature = ""
        continue
      }
      const foldLimitText = foldLimitSkipped
        ? `a further offered fold was skipped because the ${folds}-fold limit ` +
          `(max_folds_per_turn=${settings.max_folds_per_turn}) was reached, so that fold could not run`
        : ""
      const foldStepText =
        folds > 0 || commits > 0 || tried.size > 0
          ? `the fold step was tried (${folds} fold(s) started, ${commits} committed) and did not bring the answer to its floor` +
            (foldLimitText ? `; ${foldLimitText}` : "")
          : foldLimitText
            ? `the fold step was skipped: ${foldLimitText}`
            : "no fold was offered (fold not offered and cannot be tried)"
      const shorteningStepText =
        shorteningOffered || digests.length > 0
          ? `the shortening move was offered by the daemon` +
            `${digests.length > 0 ? ` (digest: ${digests.join(", ")})` : ""}` +
            ` and followed, but the input still leaves the answer ${need} tokens short of its ` +
            `${settings.output_floor_tokens}-token floor`
          : "no shortening (digest) move was offered"
      if (stop !== undefined) {
        if (stop.kind === "summariser_unavailable" || emptyDegraded) {
          if (reply.fold?.token) await abandonFold(deps, sessionID, reply.fold.token)
          if (await degradeAndDispatch(
            stop.kind === "summariser_unavailable" ? "summariser_unavailable" : "empty_summary",
            reply.fold?.token,
            String(stop.error ?? "summariser unavailable"),
          )) return
        }
        // F2: this arm is reached only with no fold and no model-free move left, which
        // is exactly the state the terminal describes — so it is the cause, and the
        // floor is the gate that made it decide this turn.
        refuseTerminal(
          `The array fits the message budget at ${verdict.est} tokens but the answer is left ${need} tokens under ` +
            `its ${settings.output_floor_tokens}-token floor (${limit} − ${verdict.est} − ${settings.admission_margin} ` +
            `= ${answer.room} tokens of room); steps tried: ${foldStepText}; ${shorteningStepText}.`,
        )
      }
      const refusal = new Refusal(
        "over_budget",
        `the request fits the ${budget}-token message budget at ${verdict.est} tokens, but the answer is left ${need} ` +
          `tokens under its ${settings.output_floor_tokens}-token floor (${limit} − ${verdict.est} − ` +
          `${settings.admission_margin} = ${answer.room} tokens of room); steps tried: ${foldStepText}; ` +
          `${shorteningStepText}; the turn is refused here instead of dispatching an answer that would be cut`,
        {
          ...shortOf,
          offered: offer,
          folds,
          commits,
          progress: { commits, folds, moves },
          digests,
          shortening_offered: shorteningOffered,
          fold_limit_skipped: foldLimitSkipped,
          max_folds_per_turn: settings.max_folds_per_turn,
          tried: [...tried.keys()],
          blocked_ms: blocked.ms,
          tried_steps: [
            foldStepText,
            shorteningStepText,
            ...[...tried.keys()].map((key) => `fold span ${key}`),
          ].filter((step) => step.length > 0),
          why_insufficient:
            `the input fits at ${verdict.est} tokens but the answer is short of its ${settings.output_floor_tokens}-token floor by ${need} tokens` +
            (lastFailure !== undefined ? `; last fold failure: ${lastFailure.class}` : "") +
            `; ${foldStepText}; ${shorteningStepText}`,
        },
      )
      log(refusal.message)
      throw refusal
    }

    if (reply.fold) {
      const coverage = foldCoverage(reply.fold)
      const span = coverage.sources
      const spanKey = coverage.key
      if (!mayTake(spanKey, foldSections(reply.fold))) {
        // C5 (a): the turn must not quietly retry a span the summariser already
        // failed on. Retrying it would produce the same failure and spend the turn;
        // the daemon's own batch-to-single fallback is the one repeat `mayTake`
        // admits, and only once per key. A shortening/digest move the same offer
        // carries is still room-making, so refuse only when none is offered;
        // otherwise fall through to the sync below, which applies the shortening.
        const shorteningOffer = offer.some((move) => typeof move?.kind === "string" && move.kind !== "fold")
        if (!shorteningOffer) {
          if (emptyDegraded && await degradeAndDispatch("empty_summary", reply.fold.token)) return
          const refusal = new Refusal(
            "over_budget",
            `the daemon re-proposed the span (${spanKey}) this attempt already spent a move on: the fold step was ` +
              `tried (${folds} fold(s) started, ${commits} committed) and it was not enough, and no shortening ` +
              `(digest) move was offered, so a repeated span is not a new move and no further run is bought while ` +
              `the request remains ${verdict.deficit} tokens over target`,
            {
              span,
              folds,
              commits,
              deficit: verdict.deficit,
              last_failure: lastFailure?.class ?? null,
              digests,
              shortening_offered: false,
              offered: offer,
              tried: [...tried.keys()],
              blocked_ms: blocked.ms,
              tried_steps: [...tried.keys()].map(
                (key) => `fold span ${key} (attempts ${tried.get(key)?.attempts ?? 1}, last failure ${lastFailure?.class ?? "unknown"})`,
              ),
              why_insufficient:
                `the daemon re-proposed span ${spanKey} after ${folds} fold(s) started and ${commits} committed` +
                (lastFailure !== undefined
                  ? `; the last failure was ${lastFailure.class}` +
                    (tried.get(spanKey)?.transient && tried.get(spanKey)?.failed
                      ? ` and the span's ${MAX_TRANSIENT_FOLD_RETRIES} retry allowance was exhausted`
                      : tried.get(spanKey)?.failed ? " and the failure was not retryable" : " and the span was committed")
                  : `; no confirmed move made enough room`) +
                ` while the request remains ${verdict.deficit} tokens over target and no shortening move was offered`,
            },
          )
          if (!emptyDegraded && await dispatchAfterRecovery(refusal.code)) return
          log(refusal.message)
          throw refusal
        }
        shorteningOffered = true
      } else if (!hasFoldSlot(spanKey)) {
        // C5: the fold limit is not a terminal state — it switches the loop to
        // model-free moves. v2's `sync` has no field to ask for those, so the only
        // honest reading of what is left is the daemon's own `moves` list; when it
        // offers nothing model-free, there is no move this hook may take.
        const modelFree = offer.some((move) => typeof move?.kind === "string" && move.kind !== "fold")
        if (!modelFree) {
          const refusal = new Refusal(
            "over_budget",
            `${folds} model fold(s) this attempt reached max_folds_per_turn (${settings.max_folds_per_turn}) and the ` +
              `daemon offers no model-free move for the remaining ${verdict.deficit} tokens; the turn is refused ` +
              `here and the next attempt resumes from the ${commits} confirmed move(s)`,
            {
              folds,
              commits,
              deficit: verdict.deficit,
              span: span.length > 0 ? span : null,
              digests,
              blocked_ms: blocked.ms,
              tried_steps: [`${folds} fold move(s) started`, ...tried.keys()].filter((step) => step.length > 0),
              why_insufficient:
                `the ${settings.max_folds_per_turn}-fold limit was reached with ${commits} committed and the daemon ` +
                `offers no model-free move for the remaining ${verdict.deficit} tokens`,
            },
          )
          if (await dispatchAfterRecovery(refusal.code)) return
          log(refusal.message)
          throw refusal
        }
        // Otherwise the rest of the ladder is model-free: fall through to the sync
        // below, which is where a daemon-side digest is taken.
      } else {
        if (await takeFold(
          reply.fold,
          `a commit of fold ${reply.fold.token} was sent and its outcome was not confirmed, so ` +
            `whether it landed is unknown; no further move is taken, ` +
            `nothing is admitted on this projection, and the next attempt reconciles it with a sync first`,
        )) return
        // The daemon measured this turn's array in its own basis; `verdict.deficit` is
        // the shim's estimator-side excess and would inflate the number by ~31 %.
        deficit = deficitOf(final, reply.tokens)
        previousSignature = ""
        continue
      }
    }

    // No fold this hook may take, no terminal, still over: one more sync carrying
    // the measured deficit. A daemon that answers the same thing twice has nothing
    // left to say, and looping on it would burn the turn.
    // A daemon "within" can still exceed the calibrated gate. Convert
    // the observed excess proportionally to daemon units and request a
    // smaller projection. The normal repeat guard still bounds no progress.
    if (reply.state === "within" && typeof reply.tokens === "number" &&
        reply.tokens > 1 && reply.tokens <= target && verdict.evidence.deciding > budget) {
      target = Math.max(1, Math.floor(reply.tokens * budget / verdict.evidence.deciding))
    }
    const signature = `${reply.state ?? "?"}/${reply.tokens ?? "?"}/${verdict.deficit}`
    if (signature === previousSignature) {
      if (emptyDegraded && await degradeAndDispatch("empty_summary", reply.fold?.token)) return
      const refusal = new Refusal(
        "over_budget",
        `the request is ${verdict.evidence.deciding} tokens against a ${budget}-token message budget and the daemon ` +
          `repeated the same answer without a move this hook can take; the turn is refused here`,
        {
          ...verdict.evidence,
          progress: { commits, folds, moves },
          offered: offer,
          digests,
          blocked_ms: blocked.ms,
          tried_steps: [...tried.keys()].map((key) => `fold span ${key}`),
          why_insufficient:
            `the daemon repeated the same answer (${verdict.evidence.deciding} tokens against a ${budget}-token budget) ` +
            `without a move this hook can take after ${folds} fold(s) and ${commits} commit(s)` +
            (lastFailure !== undefined ? `; last failure: ${lastFailure.class}` : ""),
        },
      )
      if (!emptyDegraded && await dispatchAfterRecovery(refusal.code)) return
      log(refusal.message)
      throw refusal
    }
    previousSignature = signature
    // Same basis as every other wire deficit: the array this turn would dispatch,
    // measured in chars/4 against a target in chars/4 (`verdict.deficit` is the
    // estimator-side excess and would hand the daemon a number ~31 % high).
    deficit = deficitOf(final, reply.tokens)
  }
}

/** The host's effective config, or the reason it cannot be read.
 *
 * The 2.2.5 server plugin context has no config surface at all: `app` is only
 * `{ name, version, channel }`, and the 25-key context has no `config` (captured
 * live; see `evidence/row-shape-and-host-config-2026-11-12`). A CLI-shaped host
 * can still expose `app.config.get()` (the App service, alongside
 * `app.config.path`), and `ctx.config.get()` is a pre-2.2 surface kept for a host
 * that still exposes it. Those readers are the fallback. Because the server
 * cannot attest, the supported server path is the explicit `nativeCompaction:
 * "off"` plugin option below; absence of both is a visible refusal. */
async function effectiveConfig(ctx: any): Promise<{ ok: true; config: any } | { ok: false; detail: string }> {
  const readers: Array<[string, () => unknown]> = [
    ["app.config.get", () => ctx?.app?.config?.get?.()],
    ["config.get", () => ctx?.config?.get?.()],
  ]
  const tried: string[] = []
  for (const [name, read] of readers) {
    let value: unknown
    try {
      value = read()
    } catch (error) {
      return { ok: false, detail: `the effective config could not be read: ${detailOf(error)}` }
    }
    if (value === undefined) {
      tried.push(`${name} is absent`)
      continue
    }
    try {
      const resolved: any = await value
      // An SDK-shaped reader answers `{ data }`; the App service answers the config.
      const config = resolved?.data !== undefined && resolved?.compaction === undefined ? resolved.data : resolved
      if (config === undefined || config === null) {
        tried.push(`${name} answered nothing`)
        continue
      }
      return { ok: true, config }
    } catch (error) {
      return { ok: false, detail: `the effective config could not be read: ${detailOf(error)}` }
    }
  }
  return { ok: false, detail: `the host exposes no effective config reader (${tried.join("; ")})` }
}

/** Whether native compaction is off.
 *
 * The adapter and OC2's own compaction would both rewrite the history, and the
 * adapter cannot tell which of them shrank a request. Absent, unreadable or `true`
 * all mean "cannot verify" — and C9 says that is not a state to manage in.
 *
 * The server context exposes no config reader, so the server path is an explicit
 * attestation in the same plugin entry: `nativeCompaction: "off"` (or `false`).
 * An explicit `on`, `true` or any other value overrides a readable config and
 * refuses. The readers remain for CLI-shaped hosts and for compatibility. */
async function compactionOff(ctx: any): Promise<{ ok: boolean; detail: string }> {
  const attested = ctx?.options?.nativeCompaction
  if (attested !== undefined) {
    if (attested === "off" || attested === false) {
      return { ok: true, detail: "nativeCompaction is off in the plugin options" }
    }
    return {
      ok: false,
      detail: `nativeCompaction is ${JSON.stringify(attested)}; native compaction must be off before this adapter manages a session`,
    }
  }
  try {
    const read = await effectiveConfig(ctx)
    if (!read.ok) return { ok: false, detail: read.detail }
    const auto = read.config?.compaction?.auto
    if (auto === false) return { ok: true, detail: "compaction.auto is false" }
    return {
      ok: false,
      detail: `compaction.auto is ${JSON.stringify(auto)}; native compaction must be off before this adapter manages a session`,
    }
  } catch (error) {
    return { ok: false, detail: `the effective config could not be read: ${detailOf(error)}` }
  }
}

/**
 * What this shim can report about itself (`status`): the
 * daemon's block table lives in the daemon's own `status` reply, and next to
 * that the shim states whether it is managing requests, which windows it knows,
 * the calibration it holds, and the shape of its event log.
 */
export function statusOf(deps: ContextDeps): Record<string, unknown> {
  return {
    enabled: deps.enabled !== false,
    settings: deps.settings.version,
    windows: [...deps.windows.entries()].map(([key, limit]) => ({ model: key, context: limit })),
    calibration: [...(deps.calibration ?? new Map()).entries()].map(([model, state]) => ({
      model,
      ratio: state.ratio,
      overflows: state.overflows,
    })),
    events: deps.events?.status() ?? null,
  }
}

export const FolderOpenCode = Plugin.define({
  id: "folder-oc2",
  // The TUI-side evaluation exists for its chat surface, not for the turn: it is
  // the only place OpenCode 2.2.5 exposes `ui.toast.show` (see `plugin/notice.ts`).
  tui: true,
  async setup(ctx: any) {
    const options = (ctx.options ?? {}) as Options
    const handoff = handoffModeOf(options)
    const waitLimitMs = waitLimitOf(options)
    const waitLimitAnswerTokens = waitLimitAnswerTokensOf(options)
    // Split evaluation: the host loads this plugin in the server process, which owns
    // the daemon and the folds, and again in the TUI process, which has the chat
    // surface but no session hook and no daemon binary. The TUI copy returns before
    // anything is resolved or locked: all it does is read the notices the server
    // copy recorded and show them, so a client machine that has never seen a
    // `settings-v3.json` still shows the folds its server made.
    const chat = chatNotifier(ctx)
    if (chat !== null && typeof ctx?.session?.hook !== "function") {
      const locate = () => join(resolveStateDir((ctx.options ?? {})?.stateDir, ctx), "plugin-events.jsonl")
      let path: string
      try {
        path = locate()
      } catch (error) {
        log(`no notices: ${detailOf(error)}`)
        return () => undefined
      }
      log(`showing fold notices from ${path}`)
      return watchNotices(locate, chat)
    }
    // O1: one absolute path, resolved and checked here, read here, and passed to the
    // daemon verbatim. A file that cannot be resolved or parsed is a refusal to manage
    // the session, named with the path — the daemon never starts on compiled constants.
    let settingsFile: string
    let settings: Settings
    try {
      if (options.profile !== undefined && options.settingsFile !== undefined) {
        throw new Error("name a settings profile or a settings file, not both: `profile` and `settingsFile` were both given")
      }
      settingsFile = resolveSettingsFile(options.settingsFile ?? profileFile(options.profile))
      settings = await readSettings(settingsFile)
    } catch (error) {
      log(`managing nothing: ${detailOf(error)}`)
      return () => undefined
    }
    const compaction = await compactionOff(ctx)
    if (!compaction.ok) {
      log(`managing nothing: ${compaction.detail}`)
      return () => undefined
    }
    // N13: resolved once, absolute, and handed to every consumer unchanged.
    const stateDir = resolveStateDir(options.stateDir, ctx)
    // One daemon per state directory, shared with the process's other sessions: the
    // daemon locks the directory for its life, so a backend per session would hand the
    // second session a child that exits `state_dir_locked` on every turn.
    const backend = acquireBackend(options.backend ?? DEFAULT_BACKEND, stateDir, settingsFile)
    const windows = await windowsOf(ctx)
    // This shim's own log, written beside the daemon's state so the two
    // halves of one turn can be read together. Opening it never fails the setup —
    // an unwritable directory shows up as a failure count, not as a dead plugin.
    // One writer per log path, shared across independently evaluated copies of this
    // module, so `seq` cannot be duplicated by a second evaluation.
    const events = sharedEventLog(stateDir)
    const deps: ContextDeps = {
      backend,
      ctx,
      options,
      projectDir: hostDirectory(ctx),
      windows,
      settings,
      calibration: new Map(),
      requests: new Map(),
      measured: new Map(),
      held: new Map(),
      // The catalogue is asked once per (provider, model) for the variants it
      // offers, so a fold can pick a cheaper variant of the same model.
      variants: new Map(),
      outputs: new Map(),
      enabled: true,
      waitLimitMs,
      waitLimitAnswerTokens,
      events,
      summaryToolRegistry: new Map<string, Map<string, string>>(),
      summaryToolRegistered: false,
      // A chat surface exists only in an evaluation the host gives one to; the server
      // context has none, and a null here is recorded as `shown: false` rather than
      // mistaken for a human having seen the fold.
      notify: chat,
    }
    // The host's step counts teach the size estimate; the stream is read in the background.
    if (deps.calibration !== undefined) deps.usage = startUsageWatch(ctx, {
      calibrations: deps.calibration,
      log,
      // A provider count for a key no turn seeded (a dispatch noted without a
      // calibration read) seeds here instead of being dropped: the first count
      // for a model must still teach its ratio.
      seed: (key) => calibrationOf({
        kind: settings.models[key]?.kind ?? "unbounded",
        prior: settings.estimator_prior_tokens_per_char,
        safetyFactor: settings.estimator_safety_factor,
        overflowStep: settings.overflow_step,
        maxOverflows: settings.max_consecutive_overflows,
      }),
    })
    log(`events are written to ${events.status().path}`)
    info(`status ${JSON.stringify(statusOf(deps))}`)

    // A wiring failure leaves the hook working on the stateless route (the
    // summary answers simply stop arriving through the session); it must not
    // fail the setup and take the whole plugin down with it.
    try {
      await wireSummaryRoute(deps, ctx)
    } catch (error) {
      log(`the summary route was not wired: ${detailOf(error)}`)
    }
    if (handoff !== "off") {
      try {
        await wireHandoff(deps, ctx, { holds: handoff === "on" })
      } catch (error) {
        log(`the handoff view was not wired: ${detailOf(error)}`)
      }
    }
    // FCT-8.10: the summary registry's forget hook is wired regardless of the
    // handoff mode — with `handoff: "off"` (the default) `wireHandoff` above
    // never runs, and its `onForget` would be the only teardown a forgotten
    // session's summary map ever got. A wiring failure leaves the registry
    // keyed per session and cleared at each session's own turn start; it must
    // not fail the setup.
    try {
      await wireSummaryToolForget(deps, ctx)
    } catch (error) {
      log(`the summary forget hook was not wired: ${detailOf(error)}`)
    }
    await ctx.session.hook("context", (event: any) => handleContext(deps, event))

    // The two read-only retrieval tools, registered after the hook and
    // whether or not this session is folded. Retrieval is about material already
    // replaced, so its availability must not depend on the state of a turn; the
    // daemon answers `unavailable` on its own when there is nothing to read.
    try {
      await registerRetrieval(ctx, {
        backend,
        timeoutMs: settings.daemon_request_timeout_ms,
        maxTokens: settings.expand_max_tokens,
        maxResults: DEFAULT_MAX_RESULTS,
      })
    } catch (error) {
      // A registry that refuses the tools leaves the hook working; the model
      // simply cannot ask for material this turn.
      log(`the retrieval tools were not registered: ${detailOf(error)}`)
    }

    // FCT-5a: the synthetic `summary_lookup` tool, default-off behind an env
    // opt-in. The alternative `summary_placeholder_tool` settings key was
    // considered and deferred: a settings key would need schema, docs and a
    // migration story before the rendering itself is proven, and an env flag
    // keeps an unproven arm out of every default request. A registry that
    // refuses the tool leaves the hook working; summaries simply keep the
    // baseline rendering (gate 1 stays false).
    const summaryToolOn = process.env.FOLDER_OC2_SUMMARY_TOOL === "1"
    let summaryLookupAdded = 0
    if (summaryToolOn) {
      try {
        const registry =
          deps.summaryToolRegistry ?? (deps.summaryToolRegistry = new Map<string, Map<string, string>>())
        summaryLookupAdded = await registerSummaryLookup(ctx, registry)
      } catch (error) {
        log(`the summary lookup tool was not registered: ${detailOf(error)}`)
      }
    }
    deps.summaryToolRegistered = summaryLookupAdded > 0

    // T9: the ledger tool, carrying the checkpoint expectation on its response.
    // Registered after the hook for the same reason as retrieval: a tool that
    // appears only once a fold is refused cannot be relied on by instructions
    // already in the request.
    try {
      await registerCheckpoint(ctx, { events, dir: deps.projectDir })
    } catch (error) {
      // A registry that refuses the tool leaves the hook working; the expectation
      // then has no surface this turn, which is a missing line, not a fault.
      log(`the ledger tool was not registered: ${detailOf(error)}`)
    }

    return () => {
      // Dispose stops new background folds. A running one may finish; its failures are handled
      // where they occur, so nothing is thrown into the host and the backend queue drains.
      stopDetached(deps)
      deps.usage?.dispose()
      deps.handoffState = undefined
      deps.summaryRoute = undefined
      releaseBackend(backend)
    }
  },
})

export default FolderOpenCode
