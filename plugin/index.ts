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

/** The lowered request message. `id` is optional and only present on messages that
 * came from a persisted row; tool results derived from a row carry the tool-call
 * id instead. */
interface Message {
  readonly id?: string
  readonly role: "system" | "user" | "assistant" | "tool"
  readonly content: ReadonlyArray<Record<string, unknown>>
}

interface Reply {
  readonly op: "ok"
  readonly keep?: ReadonlyArray<string>
  readonly drop?: ReadonlyArray<string>
  readonly summary?: string | null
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
 * not the rows: a drop list removes rows it names, and a message without an id —
 * a checkpoint, a system notice, anything appended after the rows were read — is
 * preserved because nothing can attribute it to a dropped row. Those bytes are
 * dispatched and were never billed. Measuring the array after the drop is the
 * only size the daemon cannot work out for itself. */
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

/** Apply the backend's drop list.
 *
 * `toLLMMessages` splits one persisted assistant row into `[assistant, …tool
 * results]`: only the assistant carries the row id, the results carry the
 * tool-call id. Dropping the assistant while keeping its results leaves the
 * provider with an orphaned tool result, so a result follows the owner its call
 * id names — and only that: a result whose call is unknown is kept.
 *
 * Everything else without an id is preserved. A checkpoint, a step-limit notice,
 * a system message and a message appended after the rows were read are model
 * input that the daemon never saw, so nothing attributes them to a dropped row
 * and they stay: dropping model-visible content is the worse error. */
export function applyDrop(
  messages: ReadonlyArray<Message>,
  drop: ReadonlySet<string>,
  summary?: string,
): Message[] {
  if (drop.size === 0) {
    if (!summary) return messages as Message[]
    return [{ role: "user", content: [{ type: "text", text: summary }] } as Message, ...messages]
  }
  const owner = new Map<string, string>()
  for (const message of messages) {
    if (!message.id) continue
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") owner.set(part.id, message.id)
    }
  }
  const out: Message[] = []
  for (const message of messages) {
    if (message.id) {
      if (!drop.has(message.id)) out.push(message)
      continue
    }
    if (message.role === "tool") {
      const call = (message.content ?? []).find(
        (part) => part?.type === "tool-result" && typeof part.id === "string",
      )
      const attributed = call ? owner.get(String(call.id)) : undefined
      if (attributed !== undefined && drop.has(attributed)) continue
      out.push(message)
      continue
    }
    out.push(message)
  }
  // The summary stands where the rows it replaced stood. Restoring the whole
  // request because the drop set covered every row would undo the fold the daemon
  // just committed, and hand the provider the summary *and* everything it
  // summarised. An empty conversation is only possible when there is no summary
  // to stand in for the rows, and that case is refused rather than papered over.
  if (out.length === 0 && !summary) return messages as Message[]
  if (summary) out.unshift({ role: "user", content: [{ type: "text", text: summary }] } as Message)
  return out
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
 * It decides nothing: persisted rows go to the daemon, the model call the daemon
 * asks for is made here, the text goes back, and the drop list and summary that
 * come back are applied to the outgoing request. Every step fails open. */
export async function handleContext(deps: ContextDeps, event: any): Promise<void> {
  const { backend, ctx, options, windows } = deps
  const callTimeoutMs = deps.callTimeoutMs ?? CALL_TIMEOUT_MS
  const summaryTimeoutMs = deps.summaryTimeoutMs ?? SUMMARY_TIMEOUT_MS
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
        await backend.call({ op: "abandon", session: sessionID, fold: fold.id }, callTimeoutMs)
      }
    }

    if (reply.budget?.dispatch === "unsafe") {
      // The message verdict is the one a fold can act on; say so. The request
      // verdict, when the turn reported sizes, is the one the provider judges.
      const sized =
        typeof reply.budget.request_safety === "string" && reply.budget.request_safety !== "unknown"
          ? ` (request ~${reply.budget.request_tokens} tokens with this turn's prompt and tools: ${reply.budget.request_safety})`
          : ""
      log(
        `dispatching ${reply.budget.tokens} tokens over a ${reply.budget.limit}-token window${sized}: ${
          reply.budget.note ?? reply.budget.fold
        }`,
      )
    }

    const drop = new Set(reply.drop ?? [])
    const summary = typeof reply.summary === "string" ? reply.summary.trim() : ""
    if (drop.size > 0 || summary.length > 0) {
      // The summary replaces the rows it covers in the conversation itself. The
      // system prompt belongs to OC2: a historical summary placed there would read
      // as standing instruction on every later turn and would sit outside the
      // position the folded rows occupied.
      event.messages = applyDrop(
        event.messages as ReadonlyArray<Message>,
        drop,
        summary.length > 0 ? summary : undefined,
      ) as typeof event.messages
    }

    // Measure the array this hook is about to hand on, after the drop: what is
    // here is the message list the provider will read. The daemon counts rows, and
    // a preserved message that never had a row is not in that count — this number
    // is, and it travels back on the next sync. It is a previous-turn floor: the
    // list changes between turns, so it can make the daemon's verdict more careful,
    // never exact. The prompt and the tool schemas travel with this turn's request
    // as `overhead` instead, assuming they are not already in `messages` — an
    // assumption about the host's lowering, not an observation of it.
    try {
      deps.measured?.set(sessionID, measure(event.messages as ReadonlyArray<Message>))
    } catch (error) {
      log(`request not measured: ${asError(error).message}`)
    }
  } catch (error) {
    log(`left the request untouched: ${error instanceof Error ? error.message : String(error)}`)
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
