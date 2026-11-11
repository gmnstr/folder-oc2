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
 *   - It never throws on a fault. OpenCode adapts async hook callbacks through
 *     `Effect.promise`, whose failure type is `never`: a rejected promise becomes
 *     a defect that propagates out of `hooks.trigger` and fails the model
 *     request. Daemon faults are therefore caught here. It *does* throw on a
 *     decision — a request measured above its window, or one that would send rows
 *     the session has already promised to withhold — because those are refusals
 *     the caller must see, not faults to be absorbed.
 *   - It fails open. No backend, a slow backend, a bad reply, an unknown message —
 *     the request goes out exactly as OpenCode built it. The cost of a missed
 *     fold is tokens; the cost of a broken request is the session. The exception
 *     is an obligation: once the daemon has written ahead that rows are withheld,
 *     the marker outlives any reply, so a turn that cannot honour the promise is
 *     refused rather than sent larger than the daemon measured.
 */
import { Plugin } from "@opencode/plugin"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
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
  /** Versioned settings file the daemon reads once at startup. Absent means the
   * daemon's shipped policy, and the file is validated by the daemon — this side
   * only carries the path, so a bad file stops the backend rather than being
   * second-guessed here. */
  settingsFile?: string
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

/** What the daemon wrote ahead about this session's withheld rows.
 *
 * The reply is not always available: a daemon that hangs, dies or answers with
 * something this hook cannot parse still holds a promise that the next request
 * must not carry certain rows. So the promise is also a file, the shim reads it
 * itself, and the three answers are kept apart — no file, a file it cannot
 * trust, and a list of rows with a total.
 *
 * `count` is everything the daemon withholds; `rows` are the ones it can name in
 * a request. When those differ the remainder is `unknown`, and a marker carrying
 * one cannot be checked against a request at all — the shim would be looking for
 * a subset of the withheld rows and calling a clean match a kept promise. */
type Marker =
  | { readonly state: "absent" }
  | { readonly state: "unreadable"; readonly detail: string }
  | {
      readonly state: "present"
      readonly rows: ReadonlyArray<string>
      readonly count: number
      readonly unknown: number
    }

function markerPath(stateDir: string, sessionID: string): string {
  return join(stateDir, `${sessionID}.obligations`)
}

async function readMarker(path: string): Promise<Marker> {
  let text: string
  try {
    text = await readFile(path, "utf8")
  } catch (error) {
    const code = (error as { code?: string }).code
    // Only a missing file means "this session withholds nothing". Every other
    // failure — a permission, a directory where a file belongs, a filesystem
    // error — means the shim cannot tell, which is not the same answer.
    if (code === "ENOENT") return { state: "absent" }
    return { state: "unreadable", detail: asError(error).message }
  }
  let parsed: any
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { state: "unreadable", detail: `the marker is not JSON: ${asError(error).message}` }
  }
  const rows = parsed?.rows
  const count = Number(parsed?.count)
  const unknown = Number(parsed?.unknown)
  if (
    !Array.isArray(rows) ||
    !rows.every((row: unknown) => typeof row === "string" && row.length > 0) ||
    !Number.isInteger(count) ||
    count < 1 ||
    !Number.isInteger(unknown) ||
    unknown < 0 ||
    rows.length + unknown !== count
  ) {
    // The daemon removes the file when the obligation is over, so a file that
    // names nothing is a half-written record, not an empty promise — and a file
    // whose total does not add up is one this hook cannot check a request
    // against, which is the same answer.
    return { state: "unreadable", detail: "the marker's rows and total do not describe one promise" }
  }
  return { state: "present", rows: rows as string[], count, unknown }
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
    private readonly settingsFile?: string,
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
    const argv = [this.bin, this.stateDir]
    // The daemon validates the file before it answers anything, so a bad one ends
    // the process with a message on stderr instead of running a policy nobody
    // chose. The shipped argv stays exactly what it was when the option is absent.
    // An empty string is still passed on: it is a path the operator stated, and the
    // daemon refuses it by name — dropping it here would run the shipped policy
    // against an option that says otherwise.
    if (this.settingsFile !== undefined) argv.push("--settings", this.settingsFile)
    const process = Bun.spawn(argv, {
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
  const sessionID = String(event?.sessionID ?? "")
  // Read before the daemon is asked anything, and outside the guarded body: the
  // marker is the one fact this hook can learn without a reply, so a marker it
  // cannot read is a decision, not a fault to be swallowed. A session with no
  // marker is the only case that may fall through to the daemon's own answer.
  const marker = sessionID
    ? await readMarker(markerPath(options.stateDir ?? DEFAULT_STATE_DIR, sessionID))
    : ({ state: "absent" } as Marker)
  if (marker.state === "unreadable") {
    const failure = new Error(
      `this session holds a write-ahead obligation marker that cannot be read (${marker.detail}); ` +
        `the daemon may be withholding rows this hook cannot see, so the turn is refused here ` +
        `rather than dispatched as if the session owed nothing`,
    )
    log(failure.message)
    throw failure
  }
  // The marker read after the daemon has answered. Declared here so the fault
  // path below can see it: a turn that failed *after* the daemon spoke must be
  // judged against what the daemon said, not against the file from before it.
  let current: Marker = marker
  try {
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

    // The daemon reconciles the marker with its own lineage when it opens a
    // session, so the file read above may be older than the truth: a crash
    // between the write-ahead and the lineage leaves a marker promising rows the
    // store never recorded. Asking the daemon is what settles it, so once it has
    // answered, the marker is read again and the second answer is the one that
    // counts. A marker that is still there after the daemon has spoken is a real
    // promise, and the request below has to keep it.
    if (sessionID) {
      current = await readMarker(markerPath(options.stateDir ?? DEFAULT_STATE_DIR, sessionID))
      if (current.state === "unreadable") {
        refusal = new Error(
          `the obligation marker for this session could not be read after the daemon answered (${current.detail}); ` +
            `the request cannot be checked against it, so the turn is refused here`,
        )
      }
    }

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
        // The fold is gone, but the projection that came with this reply is the
        // daemon's committed state and is still the best request available: it
        // carries every message the store holds under its blocks and summaries.
        // Dispatching it is what the next sync would have produced anyway, and not
        // dispatching it would drop the turn for a reason that has nothing to do
        // with what the user asked. The failure is logged, not swallowed.
        log(`the summary model failed, so the committed projection is dispatched instead: ${asError(error).message}`)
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

    // A withheld row is a promise, not a hint: the daemon left it out to fit the
    // window, so a request that still carries one is a request the daemon believes
    // it already shrank. Dispatching it would either overflow the window the
    // daemon sized for, or hand the provider rows the store has stopped accounting
    // for. Neither is a guess this hook is entitled to make, so the turn is
    // refused with the reason attached.
    //
    // The source is the durable marker, not the reply: a reply is one turn's
    // answer and the marker is the record the daemon wrote before it ever sent
    // one. Where both exist they must agree — a marker that lists rows while the
    // reply reports none is a daemon that has forgotten its own promise, and this
    // hook cannot tell which of the two to believe.
    //
    // The marker is also the only source that can speak about rows it cannot
    // name: an obligation whose rows have no host name is one the request cannot
    // be searched for, so the turn is refused rather than checked against a
    // subset and called clean.
    const withheld = reply.withheld
    const fromReply: string[] = Array.isArray(withheld?.ids)
      ? withheld.ids.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : []
    const reportedRows = Number(withheld?.rows ?? 0)
    if (current.state === "present" && current.unknown > 0) {
      refusal = new Error(
        `this session withholds ${current.count} rows and ${current.unknown} of them have no name in this request, ` +
          `so the request cannot be checked against the promise; the turn is refused here rather than dispatched ` +
          `as if the unnamed rows were gone`,
      )
    }
    const promised = Array.from(
      new Set([...(current.state === "present" ? current.rows : []), ...fromReply]),
    )
    if (promised.length > 0) {
      const carriedRows = new Set(
        (event.messages as ReadonlyArray<Message>)
          .map((message) => message.id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      )
      const stillThere = promised.filter((id) => carriedRows.has(id))
      const promiseMoved =
        current.state === "present" && reportedRows > 0 && reportedRows !== current.count
      const replyDisagrees = current.state === "present" && reportedRows === 0
      if (replyDisagrees || promiseMoved || stillThere.length > 0) {
        refusal = new Error(
          `the daemon withheld ${promised.length} rows and this request still carries ${stillThere.length} of them` +
            `${stillThere.length > 0 ? ` (${stillThere.slice(0, 4).join(", ")})` : ""}` +
            `${replyDisagrees ? "; the durable marker lists them but this reply reports none withheld" : ""}` +
            `${promiseMoved ? `; the marker counts ${current.count} rows and the reply ${reportedRows}` : ""}; ` +
            `the projection could not be applied as promised, so the turn is refused here rather than sent at a size the daemon did not measure`,
        )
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
    const detail = error instanceof Error ? error.message : String(error)
    // Fails open on an ordinary turn: a missing backend, a slow one, a reply this
    // hook cannot parse — the request goes out as the host built it, and the cost
    // is a missed fold. That is not true once the session owes something: the
    // marker says rows were promised away, so dispatching the host's own array
    // would send them back and undo the shrink the daemon already sized for. The
    // obligation is durable, so silence about it is not consent to ignore it.
    //
    // The marker is read *again* here, and that is the point of this branch. The
    // snapshot taken before the call says what was true before it; a daemon that
    // withheld rows, wrote the marker and then died, stalled or answered with
    // something unparseable leaves a promise that only a fresh read can see. Using
    // the old snapshot would dispatch exactly the rows the daemon just promised
    // away, in the one case where it had already committed to withholding them.
    if (sessionID) {
      try {
        current = await readMarker(markerPath(options.stateDir ?? DEFAULT_STATE_DIR, sessionID))
      } catch (reread) {
        current = {
          state: "unreadable",
          detail: reread instanceof Error ? reread.message : String(reread),
        }
      }
    }
    if (current.state === "unreadable") {
      refusal = new Error(
        `the daemon could not be asked (${detail}) and this session's obligation marker cannot be read ` +
          `(${current.detail}); whether rows were withheld is unknown, so the turn is refused here rather than ` +
          `dispatched as if the session owed nothing`,
      )
    } else if (current.state === "present") {
      refusal = new Error(
        `the daemon could not be asked (${detail}) while this session's obligation marker still withholds ` +
          `${current.count} rows (${current.rows.slice(0, 4).join(", ")}); ` +
          `the request is refused here rather than dispatched at a size the daemon never measured`,
      )
    } else {
      log(`left the request untouched: ${detail}`)
    }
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
    const backend = new Backend(
      options.backend ?? DEFAULT_BACKEND,
      options.stateDir ?? DEFAULT_STATE_DIR,
      options.settingsFile,
    )
    const windows = await windowsOf(ctx)
    const deps: ContextDeps = { backend, ctx, options, windows }

    await ctx.session.hook("context", (event: any) => handleContext(deps, event))

    return () => backend.stop()
  },
})

export default ACPOpenCode
