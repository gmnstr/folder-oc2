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
  readonly fold?: { readonly id: number; readonly prompt: string } | null
}

function log(message: string) {
  try {
    console.error(`[acp-oc2] ${message}`)
  } catch {
    // stderr may be closed; nothing to do
  }
}

function withTimeout<T>(value: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms)
    value.then(
      (result) => {
        clearTimeout(timer)
        resolve(result)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

class Backend {
  private process: ReturnType<typeof Bun.spawn> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private buffer = ""
  private ready: string[] = []
  private waiters: ((line: string) => void)[] = []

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

  stop() {
    try {
      this.process?.kill()
    } catch {
      // already gone
    }
    this.process = null
  }

  private async send(request: unknown, timeoutMs: number): Promise<Reply> {
    await this.ensure()
    const process = this.process
    if (!process?.stdin) throw new Error("backend did not start")
    process.stdin.write(`${JSON.stringify(request)}\n`)
    await process.stdin.flush()
    const parsed = JSON.parse(await withTimeout(this.nextLine(), timeoutMs))
    if (parsed?.op === "error") throw new Error(`${parsed.kind}: ${parsed.detail}`)
    return parsed as Reply
  }

  private nextLine(): Promise<string> {
    const ready = this.ready.shift()
    if (ready !== undefined) return Promise.resolve(ready)
    return new Promise<string>((resolve) => this.waiters.push(resolve))
  }

  private deliver(line: string) {
    const resolve = this.waiters.shift()
    if (resolve) resolve(line)
    else this.ready.push(line)
  }

  private async ensure(): Promise<void> {
    if (this.process) return
    const process = Bun.spawn([this.bin, this.stateDir], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "inherit",
    })
    this.process = process
    void this.pump(process)
    void process.exited.then(() => {
      if (this.process === process) this.process = null
    })
  }

  private async pump(process: ReturnType<typeof Bun.spawn>): Promise<void> {
    const reader = (process.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      this.buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const newline = this.buffer.indexOf("\n")
        if (newline === -1) break
        const line = this.buffer.slice(0, newline)
        this.buffer = this.buffer.slice(newline + 1)
        if (line.trim()) this.deliver(line)
      }
    }
  }
}

/** Apply the backend's drop list.
 *
 * `toLLMMessages` splits one persisted assistant row into `[assistant, …tool
 * results]`: only the assistant carries the row id, the results carry the
 * tool-call id. Dropping the assistant while keeping its results leaves the
 * provider with an orphaned tool result, so a result follows its owner. Anything
 * the backend did not mention — the step-limit notice, a checkpoint, a message
 * appended after the rows were read — is kept: not dropping is always safe, and a
 * drop list is the only instruction that is acted on. */
function applyDrop(messages: ReadonlyArray<Message>, drop: ReadonlySet<string>): Message[] {
  if (drop.size === 0) return messages as Message[]
  const owner = new Map<string, string>()
  for (const message of messages) {
    if (!message.id) continue
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") owner.set(part.id, message.id)
    }
  }
  const out: Message[] = []
  let inherited = true
  for (const message of messages) {
    if (message.id) {
      inherited = !drop.has(message.id)
      if (inherited) out.push(message)
      continue
    }
    if (message.role === "tool") {
      const call = (message.content ?? []).find(
        (part) => part?.type === "tool-result" && typeof part.id === "string",
      )
      const attributed = call ? owner.get(String(call.id)) : undefined
      const kept = attributed === undefined ? inherited : !drop.has(attributed)
      if (kept) out.push(message)
      continue
    }
    if (inherited) out.push(message)
  }
  // Never hand the provider an empty conversation.
  return out.length > 0 ? out : (messages as Message[])
}

/** Plain row projection: exact ids, a role, and text for the summary prompt only.
 * What is sent to the model is never rebuilt from these strings. */
function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({
    id: String(message?.id ?? ""),
    role: String(message?.type ?? "unknown"),
    text: textOf(message),
  }))
}

function textOf(message: any): string {
  switch (message?.type) {
    case "user":
      return String(message.text ?? "") + note("files", message.files) + note("skills", message.skills)
    case "system":
      return String(message.text ?? "")
    case "compaction":
      return `[checkpoint ${String(message.status ?? "?")}] ${String(message.summary ?? "")}`
    case "shell":
      return `$ ${String(message.command ?? "")} (${String(message.status ?? "?")})\n${String(
        message.output?.output ?? "",
      )}`
    case "assistant":
      return (message.content ?? []).map(partOf).filter(Boolean).join("\n")
    default:
      return ""
  }
}

function partOf(part: any): string {
  switch (part?.type) {
    case "text":
      return String(part.text ?? "")
    case "reasoning":
      return ""
    case "tool": {
      const state = part.state ?? {}
      return [`[tool ${String(part.name ?? "?")} ${String(state.status ?? "?")}]`, clip(state.input), clip(state.content ?? state.error)]
        .filter(Boolean)
        .join(" ")
    }
    default:
      return ""
  }
}

function clip(value: unknown): string {
  if (value === undefined || value === null) return ""
  try {
    const text = JSON.stringify(value)
    return text.length > 4_000 ? `${text.slice(0, 4_000)}…` : text
  } catch {
    return ""
  }
}

function note(label: string, value: unknown): string {
  return Array.isArray(value) && value.length > 0 ? `\n[${label}: ${value.length}]` : ""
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

export const ACPOpenCode = Plugin.define({
  id: "acp-oc2",
  async setup(ctx: any) {
    const options = (ctx.options ?? {}) as Options
    const backend = new Backend(options.backend ?? DEFAULT_BACKEND, options.stateDir ?? DEFAULT_STATE_DIR)
    const windows = await windowsOf(ctx)

    await ctx.session.hook("context", async (event: any) => {
      try {
        const sessionID = String(event.sessionID)
        const rows = rowsOf(await ctx.session.context({ sessionID }))
        if (rows.length === 0) return
        const model = event.model ?? {}
        const limit =
          Number(options.contextLimit ?? 0) ||
          windows.get(`${String(model.providerID ?? "")}/${String(model.id ?? "")}`) ||
          0

        let reply = await backend.call({ op: "sync", session: sessionID, limit, rows }, CALL_TIMEOUT_MS)

        if (reply.fold) {
          const generated = await withTimeout(
            Promise.resolve(ctx.generate.text({ prompt: reply.fold.prompt, model: event.model })),
            SUMMARY_TIMEOUT_MS,
          )
          const summary = typeof generated?.text === "string" ? generated.text.trim() : ""
          if (summary.length > 0) {
            reply = await backend.call(
              { op: "commit", session: sessionID, fold: reply.fold.id, summary },
              CALL_TIMEOUT_MS,
            )
          }
        }

        if (reply.budget?.dispatch === "unsafe") {
          log(
            `dispatching ${reply.budget.tokens} tokens over a ${reply.budget.limit}-token window: ${
              reply.budget.note ?? reply.budget.fold
            }`,
          )
        }

        const drop = new Set(reply.drop ?? [])
        if (drop.size > 0) {
          event.messages = applyDrop(event.messages as ReadonlyArray<Message>, drop) as typeof event.messages
        }
        if (typeof reply.summary === "string" && reply.summary.length > 0) {
          event.system.push({ type: "text", text: reply.summary })
        }
      } catch (error) {
        log(`left the request untouched: ${error instanceof Error ? error.message : String(error)}`)
      }
    })

    return () => backend.stop()
  },
})

export default ACPOpenCode
