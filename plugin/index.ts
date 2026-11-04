/**
 * ACP for OpenCode v2 — transport only.
 *
 * This file moves three things and decides nothing:
 *
 *   1. the session's persisted rows go to the Rust backend (`acp-oc2d`),
 *   2. the backend's drop list and summary text come back and are applied to the
 *      outgoing request,
 *   3. when the backend asks for a summary, the model call is made here and the
 *      text handed back.
 *
 * Every ACP decision — when a fold is due, which span it covers, what the summary
 * prompt says, what is durable, how a revert is absorbed — lives in
 * `project/src/main.rs`.
 *
 * Two rules make this safe to leave enabled:
 *
 *   - It never throws. OpenCode adapts async hook callbacks through
 *     `Effect.promise`, whose failure type is `never`: a rejected promise becomes
 *     a defect that propagates out of `hooks.trigger` and fails the model
 *     request. Every path here is wrapped in `try/catch`.
 *   - It fails open. No backend, a slow backend, a bad reply, an unknown message —
 *     the request goes out exactly as OpenCode built it. The cost of a missed
 *     fold is tokens; the cost of a broken request is the session.
 */
import { Plugin } from "@opencode/plugin"
import { applyProjection } from "./projection"
import type { Message, ProjectionEntry } from "./projection"

export { applyProjection } from "./projection"
export type { Message, ProjectionEntry } from "./projection"

const DEFAULT_BACKEND = "acp-oc2d"
const DEFAULT_STATE_DIR = ".acp-oc2"
const CALL_TIMEOUT_MS = 10_000
const SUMMARY_TIMEOUT_MS = 120_000

interface Options {
  /** Path to the `acp-oc2d` binary. */
  backend?: string
  /** Directory for journals, floor files and store ids. */
  stateDir?: string
  /** Model context window, if it cannot be read from the model list. */
  contextLimit?: number
}

interface Reply {
  readonly op: "ok"
  readonly keep?: ReadonlyArray<string>
  readonly drop?: ReadonlyArray<string>
  /** The request, in order: what to carry and where each summary stands. The
   * shim no longer reads a single top-level summary, because a projection may
   * hold several and their order is part of the answer. */
  readonly projection?: ReadonlyArray<ProjectionEntry>
  readonly fold?: { readonly id: string; readonly prompt: string } | null
  /** Which way the daemon took a commit: a duplicate or a no-op is a successful
   * reply that changed nothing, and the shim says so. */
  readonly accept?: "committed" | "duplicate" | "noop"
  readonly budget?: {
    readonly dispatch?: string
    readonly tokens?: number
    readonly limit?: number
    readonly note?: string
    readonly fold?: string
    readonly dispatch_tokens?: number
    readonly request_tokens?: number | null
    readonly request_safety?: string
    readonly request_note?: string
    readonly scope?: string
    readonly observed?: { readonly chars: number; readonly tokens: number; readonly messages: number } | null
    readonly overhead?: { readonly chars: number; readonly system: number; readonly tools: number } | null
  }
  readonly detail?: string
  readonly kind?: string
}

/** The size of a request in the daemon's own basis: code points of the serialized
 * message array over four, the same `chars / 4` the daemon bills with, so the two
 * numbers can be compared without converting either. */
export interface Measurement {
  readonly chars: number
  readonly tokens: number
  readonly messages: number
}

/** Measure a message array the way the daemon would.
 *
 * This exists because the daemon counts the rows it was given and the request is
 * not the rows: a projection removes the rows it covers with a summary, and a
 * message without an id — a checkpoint, a system notice, anything appended after
 * the rows were read — is carried because nothing can attribute it to a row the
 * projection covered. Those bytes are dispatched and were never billed. Measuring
 * the array after the projection is the only size the daemon cannot work out for
 * itself. */
export function measure(messages: ReadonlyArray<unknown>): Measurement {
  const chars = Array.from(JSON.stringify(messages) ?? "").length
  return { chars, tokens: Math.ceil(chars / 4), messages: messages.length }
}

/** The size of a value as JSON, in code points, or zero when it is absent. */
function charsOf(value: unknown): number {
  if (value === undefined || value === null) return 0
  return Array.from(JSON.stringify(value) ?? "").length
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
 * this is same-turn evidence, unlike `measure`, which can only describe the turn
 * before. Only sizes cross the boundary: the prompt text and the tool schemas are
 * counted here and never sent to the daemon or written anywhere.
 *
 * It is an estimate on the hook's own JSON, not the provider's count. On the one
 * measured turn the two encodings differed in both directions — the hook carried
 * more `system` and less `tools` than the wire — so neither side bounds the other.
 * The figures are in README and in the staged evidence
 * (`EVIDENCE-frozen-k3732412.md`); they are one turn's, not constants. */
export function overheadOf(event: any): Overhead {
  const system = charsOf(event?.system)
  const tools = charsOf(event?.tools)
  return { chars: system + tools, system, tools }
}

export interface ContextDeps {
  /** Anything with the `Backend.call` shape — a stub in the checks. */
  backend: { call(request: unknown, timeoutMs: number): Promise<Reply> }
  ctx: {
    session: { context(args: { sessionID: string }): Promise<unknown> }
    generate: { text(args: { prompt: string; model: unknown }): unknown }
  }
  options: Options
  windows: Map<string, number>
  callTimeoutMs?: number
  summaryTimeoutMs?: number
  /** Size of the request dispatched last turn, per session, handed back on the
   * next sync. The daemon cannot see a preserved message that never had a row, so
   * this is the only report it gets of what actually left here for the message
   * list. It is a previous-turn floor, not a measurement of the current turn:
   * messages change between turns. The prompt and the tool schemas are sized
   * separately and in the same turn, by `overheadOf`; that separation is an
   * assumption about how the host builds a request, not something this plugin
   * can observe. */
  measured?: Map<string, Measurement>
}

function log(message: string) {
  try {
    console.error(`[acp-oc2] ${message}`)
  } catch {
    // stderr may be closed; nothing to do
  }
}

function info(message: string) {
  try {
    console.info(`[acp-oc2] ${message}`)
  } catch {
    // stdout may be closed; nothing to do
  }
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

type Child = ReturnType<typeof Bun.spawn>
type Sink = NonNullable<Child["stdin"]>

interface Waiter {
  resolve(reply: unknown): void
  reject(error: Error): void
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

/** One NDJSON child, one request in flight.
 *
 * The protocol carries no request id, so a reply belongs to the request that is
 * waiting when it arrives. That makes every transport fault fatal: a request
 * that timed out leaves its waiter behind, and the daemon's late answer would be
 * read as the next request's. Instead the child is dropped and the next `call`
 * spawns a fresh one — a lost session in the daemon costs a cold start, an
 * off-by-one reply costs a corrupted context. */
export class Backend {
  private process: Child | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private buffer = ""
  private waiters: Waiter[] = []

  constructor(
    private readonly bin: string,
    private readonly stateDir: string,
  ) {}

  /** Serialized: the backend is a single writer per session, and a fold proposal
   * must not be prepared against state another request has already moved. */
  call(request: unknown, timeoutMs: number): Promise<Reply> {
    const run = this.queue.then(() => this.send(request, timeoutMs))
    this.queue = run.catch(() => undefined)
    return run
  }

  /** Stop the child. Waiters are failed rather than left to hang on a reply that
   * cannot arrive. */
  stop() {
    this.fail(this.process, new Error("the backend was stopped"))
  }

  private async send(request: unknown, timeoutMs: number): Promise<Reply> {
    await this.ensure()
    const process = this.process
    const stdin = process?.stdin
    if (!process || !stdin) throw new Error("the backend did not start")
    const parsed = (await this.exchange(process, stdin, JSON.stringify(request), timeoutMs)) as {
      op?: string
      kind?: string
      detail?: string
    }
    if (parsed?.op === "error") throw new Error(`${parsed.kind}: ${parsed.detail}`)
    return parsed as Reply
  }

  private exchange(process: Child, stdin: Sink, line: string, timeoutMs: number): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      let settled = false
      // A timeout is fatal to the transport, never just to this request: the
      // child will still write its answer, and a later request would read it.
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
        if (flushed instanceof Promise) void flushed.catch((error) => this.fail(process, asError(error)))
      } catch (error) {
        this.fail(process, asError(error))
      }
    })
  }

  /** Drop the child, clear every queue and fail every waiter. `process` names the
   * child the fault belongs to; a stale report for an already-replaced child is
   * ignored so it cannot tear down its successor. */
  private fail(process: Child | null, error: Error) {
    if (process !== null && this.process !== process) return
    const current = this.process
    this.process = null
    this.buffer = ""
    const waiters = this.waiters
    this.waiters = []
    if (current) {
      try {
        current.kill()
      } catch {
        // already gone
      }
    }
    for (const waiter of waiters) waiter.reject(error)
  }

  /** One reply per request: a line nobody is waiting for is a protocol fault,
   * not something to buffer — buffering it would hand it to the next request. */
  private deliver(reply: unknown) {
    const waiter = this.waiters.shift()
    if (waiter) {
      waiter.resolve(reply)
      return
    }
    this.fail(this.process, new Error("the backend wrote a reply that no request was waiting for"))
  }

  private async ensure(): Promise<void> {
    if (this.process) return
    const process = Bun.spawn([this.bin, this.stateDir], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "inherit",
    })
    this.process = process
    this.buffer = ""
    void this.pump(process)
    void process.exited.then((code) => {
      this.fail(process, new Error(`the backend exited with code ${code}`))
    })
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
          // A line that is not JSON is a protocol error: it cannot be matched to
          // a request, and leaving it in the stream would shift every later reply.
          this.fail(process, new Error(`the backend wrote a line that is not JSON: ${line.slice(0, 120)}`))
          return
        }
        this.deliver(reply)
      }
    }
  }
}

/** Plain row projection: the id and the row exactly as OC2 holds it.
 *
 * Nothing is rendered, clipped or dropped here. A tool result is forwarded whole
 * and reasoning is kept, so a change past any display cap still reaches the daemon
 * as a change, and the kernel binds the bytes the host actually has. Rendering is
 * the daemon's business: it reads the row back out of what it stored. */
function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({
    id: String(message?.id ?? ""),
    type: String(message?.type ?? "unknown"),
    raw: message,
  }))
}

/** Context windows, read once at load. A missing window is not an error: the
 * backend treats `limit: 0` as "no budget known" and proposes nothing. */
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
    log(`model list unavailable: ${error instanceof Error ? error.message : String(error)}`)
  }
  return windows
}

/** The context hook, extracted so a check can drive it without a live session.
 *
 * It decides nothing about *what* to send: persisted rows go to the daemon, the
 * model call the daemon asks for is made here, the text goes back, and the
 * projection that comes back is applied to the outgoing request. Every step
 * fails open — the request goes out as the host built it — with one exception:
 * after every move the daemon could make, this hook can measure the exact array
 * it is about to dispatch, and if that array is over the window the provider
 * enforces, sending it costs a failed turn and a retry at best. That case is
 * refused with an explicit error instead of dispatched hopefully. */
export async function handleContext(deps: ContextDeps, event: any): Promise<void> {
  const { backend, ctx, options, windows } = deps
  const callTimeoutMs = deps.callTimeoutMs ?? CALL_TIMEOUT_MS
  const summaryTimeoutMs = deps.summaryTimeoutMs ?? SUMMARY_TIMEOUT_MS
  // Set inside the guarded body, raised after it: the guards below must never
  // turn a daemon fault into a thrown error, but a measured over-window request
  // is not a fault, it is a decision, and it has to leave this function.
  let refusal: Error | null = null
  try {
    const sessionID = String(event.sessionID)
    const rows = rowsOf(await ctx.session.context({ sessionID }))
    if (rows.length === 0) return
    const model = event.model ?? {}
    const limit =
      Number(options.contextLimit ?? 0) ||
      windows.get(`${String(model.providerID ?? "")}/${String(model.id ?? "")}`) ||
      0

    // What the last turn dispatched, if this plugin process measured one. Absent
    // on the first turn and after a restart, which is a state the daemon has to
    // read as unknown rather than as zero.
    const measured = deps.measured?.get(sessionID)
    // Same-turn sizes for the parts of the request that are not messages. Sending
    // nothing when the host carries neither keeps absent distinct from zero, so
    // the daemon reports `unknown` instead of a confident small number. A value
    // that cannot be serialised is reported as no size at all: failing to size the
    // turn is not a reason to leave the request untouched.
    let overhead: Overhead | undefined
    try {
      const sized = overheadOf(event)
      if (sized.chars > 0) overhead = sized
    } catch (error) {
      log(`overhead not measured: ${asError(error).message}`)
    }
    let reply = await backend.call(
      {
        op: "sync",
        session: sessionID,
        limit,
        rows,
        ...(measured ? { measured } : {}),
        ...(overhead ? { overhead } : {}),
      },
      callTimeoutMs,
    )

    const fold = reply.fold
    if (fold) {
      let generated: any
      try {
        generated = await withTimeout(
          Promise.resolve(ctx.generate.text({ prompt: fold.prompt, model: event.model })),
          summaryTimeoutMs,
          "the model did not answer",
        )
      } catch (error) {
        try { await backend.call({ op: "abandon", session: sessionID, fold: fold.id }, callTimeoutMs) }
        catch (cleanup) { log(`abandon failed: ${asError(cleanup).message}`) }
        throw error
      }
      const summary = typeof generated?.text === "string" ? generated.text.trim() : ""
      if (summary.length > 0) {
        reply = await backend.call(
          { op: "commit", session: sessionID, fold: fold.id, summary },
          callTimeoutMs,
        )
        // A duplicate or a no-op is a successful commit that changed nothing;
        // say so rather than leaving it invisible in the log.
        if (reply.accept && reply.accept !== "committed") {
          info(`fold ${fold.id} was not committed: accept=${reply.accept}`)
        }
      } else {
        // The same tolerance the model-failure branch has: a daemon that cannot
        // take the abandon must not turn "the model returned nothing" into a
        // thrown error. The proposal lapses on its own lease either way.
        try { await backend.call({ op: "abandon", session: sessionID, fold: fold.id }, callTimeoutMs) }
        catch (cleanup) { log(`abandon failed: ${asError(cleanup).message}`) }
      }
    }

    if (reply.budget?.dispatch === "unsafe") {
      // The message verdict is the one a fold can act on; say so. The request
      // verdict, when the turn reported sizes, is the one the provider judges —
      // and the measurement below is what this hook refuses on.
      const sized =
        typeof reply.budget.request_safety === "string" && reply.budget.request_safety !== "unknown"
          ? ` (request ~${reply.budget.request_tokens} tokens with this turn's prompt and tools: ${reply.budget.request_safety})`
          : ""
      log(
        `the daemon reports ${reply.budget.tokens} tokens over a ${reply.budget.limit}-token window and has no further move${sized}: ${
          reply.budget.note ?? reply.budget.fold
        }`,
      )
    }

    const projection = reply.projection
    if (projection && projection.length > 0) {
      // The projection is the request: rows it does not name are not sent, and a
      // summary stands exactly where the rows it replaced stood. The system prompt
      // belongs to OC2, so no summary is ever placed there: a historical summary
      // in the system slot would read as standing instruction on every later turn.
      const before = event.messages
      const next = applyProjection(
        event.messages as ReadonlyArray<Message>,
        projection,
      ) as typeof event.messages
      event.messages = next
      if (next === before) {
        // The adapter refuses a projection it cannot materialise without guessing:
        // an unknown or ambiguous id, a blank summary, a summary whose rows this
        // request does not carry, or a materialisation that would orphan a result.
        // The request is then the host's own, which is larger than the daemon
        // advised — say so, because the measurement below will be the first honest
        // size the daemon sees of it.
        log("the projection was not applied; dispatching the request as the host built it")
      }
    }

    // Measure the array this hook is about to hand on, after the projection: what
    // is here is the message list the provider will read. The daemon counts rows,
    // and a preserved message that never had a row is not in that count — this
    // number is, and it travels back on the next sync. It is a previous-turn
    // floor: the list changes between turns, so it can make the daemon's verdict
    // more careful, never exact. The prompt and the tool schemas travel with this
    // turn's request as `overhead` instead, assuming they are not already in
    // `messages` — an assumption about the host's lowering, not an observation.
    let sent: ReturnType<typeof measure> | null = null
    try {
      sent = measure(event.messages as ReadonlyArray<Message>)
      deps.measured?.set(sessionID, sent)
    } catch (error) {
      log(`request not measured: ${asError(error).message}`)
    }

    // The one decision this hook makes. The daemon has already taken every legal
    // move it has; what is left is either under the window or over it, and this is
    // the only place that can tell which, because it is the only place holding the
    // array that will actually be sent. `budget.limit` is the provider's window,
    // not the daemon's three-quarter ceiling, so the estimate's error has room
    // before it decides to refuse. When a reply carries no window — an error reply,
    // or a daemon that reports a projection without a budget — the window this
    // hook told the daemon at the top of the turn is the same number, so it is used
    // instead of falling back to "unknown": the host gave it, it was not guessed,
    // and a zero still means no window is known.
    const reported = typeof reply.budget?.limit === "number" && reply.budget.limit > 0 ? reply.budget.limit : undefined
    const window = reported ?? (limit > 0 ? limit : undefined)
    // The prompt and the tool schemas are computed from the same turn and travel in
    // the same request, so they belong in the size this hook compares against the
    // window. The daemon adds them to `request_tokens` for the same reason. When the
    // host carries neither, nothing is added — that is a gap in what this turn could
    // measure, not a claim that the request has no prompt.
    const carried = overhead ? Math.ceil(overhead.chars / 4) : 0
    const total = sent ? sent.tokens + carried : 0
    if (sent && window !== undefined && total > window) {
      refusal = new Error(
        `the request is ${total} tokens against a ${window}-token window after every move the daemon has ` +
          `(${sent.tokens} in messages${carried > 0 ? `, ${carried} in the prompt and tool schemas` : ", overhead not sized"}); ` +
          `sending it would be refused by the provider, so this turn is refused here with the size attached ` +
          `(${reply.budget?.note ?? reply.budget?.fold ?? "no further move"})`,
      )
    }
  } catch (error) {
    log(`left the request untouched: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (refusal) {
    log(refusal.message)
    throw refusal
  }
}

export const ACPOpenCode = Plugin.define({
  id: "acp-oc2",
  async setup(ctx: any) {
    const options = (ctx.options ?? {}) as Options
    const backend = new Backend(options.backend ?? DEFAULT_BACKEND, options.stateDir ?? DEFAULT_STATE_DIR)
    const windows = await windowsOf(ctx)
    const deps: ContextDeps = { backend, ctx, options, windows }

    await ctx.session.hook("context", (event: any) => handleContext(deps, event))

    return () => backend.stop()
  },
})

export default ACPOpenCode
