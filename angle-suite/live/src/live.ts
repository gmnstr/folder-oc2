// Safety: live adapter executes a paid OpenCode run only when explicitly invoked in live mode;
// it uses an isolated per-run HOME/XDG tree, never prints secrets, redacts evidence, and stops at caps.

import { existsSync, readFileSync, readdirSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import type { Budget } from "./budget"
import type {
  CleanEnvPlanLike,
  FoldDetailRec,
  ManagerEventRec,
  PriceSheet,
  RawLiveRun,
  RequestRec,
  RunStatus,
  TaskDef,
  ToolCallRec,
  UsageRec,
  WaitingEvidenceRec,
} from "./types"
import { extractShorteningEvidence } from "./shortening"
import { extractWaitingEvidence } from "./waiting"
import {
  PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
  asNumber,
  asRecord,
  asString,
  computeRequestCost,
  ensureDir,
  nowIso,
  redactText,
  writeJsonSync,
  writeTextSync,
} from "./util"

export interface LiveRunOptions {
  runId: string
  scheduleId: string
  arm: "folder-frozen" | "folder" | "bili" | "control"
  task: TaskDef
  repeat: number
  orderIndex: number
  seed: string
  mode: "live"
  plan: CleanEnvPlanLike
  opencodeBin: string
  repoDir: string
  promptText: string
  serverPassword: string
  prices: PriceSheet
  budget: Budget
  model: { route: string; provider: string; id: string; canonicalRoute: string | null }
  caps: RawLiveRun["caps"]
  fixture: RawLiveRun["fixture"]
  runDir: string
  taskTimeoutMs?: number
  startupTimeoutMs?: number
  serverLog?: string | null
}

function authHeader(password: string): string {
  return "Basic " + Buffer.from(`opencode:${password}`).toString("base64")
}

function scrubSecrets(text: string, secretEnv: Record<string, string>): string {
  let out = text
  for (const value of Object.values(secretEnv)) {
    if (value && value.length >= 4) out = out.split(value).join("[REDACTED]")
  }
  return redactText(out)
}

async function freePort(): Promise<number> {
  return await new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : 0
      server.close(() => (port > 0 ? resolvePort(port) : reject(new Error("could not allocate loopback port"))))
    })
  })
}

export type SessionTerminalKind =
  | "idle"
  | "execution-succeeded"
  | "execution-failed"
  | "execution-interrupted"
  | "session-error"
  | "prompt-error"

export interface SessionTerminalOutcome {
  kind: SessionTerminalKind
  eventType: string
  failureText?: string
}

function failureTextFromEvent(type: string, data: Record<string, unknown>): string {
  const err = asRecord(data.error)
  const inner = asRecord(err.error)
  const code = asString(err.type) ?? asString(inner.type) ?? asString(data.errorType)
  const msg = asString(err.message) ?? asString(inner.message) ?? asString(data.message) ?? asString(err.error)
  const status = asNumber(err.status ?? data.status)
  const parts: string[] = []
  if (code) parts.push(code)
  if (typeof status === "number") parts.push(`HTTP ${status}`)
  if (msg) parts.push(msg)
  if (parts.length > 0) {
    const text = parts.join(": ")
    return text.length > 800 ? text.slice(0, 800) : text
  }
  const fallback = JSON.stringify(data ?? {})
  return `${type}: ${fallback.slice(0, 500)}`
}

/** Classify SSE session events. Only terminal lifecycle events resolve the task wait. */
export function classifySessionTerminalEvent(type: string, data: Record<string, unknown>): SessionTerminalOutcome | null {
  if (type === "session.execution.failed") {
    return { kind: "execution-failed", eventType: type, failureText: failureTextFromEvent(type, data) }
  }
  if (type === "session.execution.interrupted") {
    const why = asString(data.reason)
    return { kind: "execution-interrupted", eventType: type, failureText: why ? `interrupted (${why})` : "interrupted" }
  }
  if (type === "session.execution.succeeded") {
    return { kind: "execution-succeeded", eventType: type }
  }
  if (type === "session.idle") {
    return { kind: "idle", eventType: type }
  }
  if (type === "session.status") {
    const st = asRecord(data.status)
    if (asString(st.type) === "idle") return { kind: "idle", eventType: type }
    return null
  }
  if (type.startsWith("session.") && (type.endsWith(".error") || type === "session.fatal")) {
    return { kind: "session-error", eventType: type, failureText: failureTextFromEvent(type, data) }
  }
  return null
}

function usageFrom(value: unknown): UsageRec {
  const rec = asRecord(value)
  const cache = asRecord(rec.cache)
  return {
    inputTokens: asNumber(rec.input, 0) ?? 0,
    outputTokens: asNumber(rec.output, 0) ?? 0,
    reasoningTokens: asNumber(rec.reasoning),
    cacheReadTokens: asNumber(cache.read, 0) ?? 0,
    cacheWriteTokens: asNumber(cache.write, 0) ?? 0,
  }
}

function usageTotal(u: UsageRec): number {
  return u.inputTokens + u.outputTokens + (u.reasoningTokens ?? 0) + u.cacheReadTokens + u.cacheWriteTokens
}

function moneyUsd(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  const rec = asRecord(value)
  const n = asNumber(rec.usd ?? rec.amount ?? rec.value)
  return n
}

interface Deferred<T> {
  promise: Promise<T>
  resolve: (v: T) => void
}
function deferred<T>(): Deferred<T> {
  let resolveFn!: (v: T) => void
  const promise = new Promise<T>((res) => { resolveFn = res })
  return { promise, resolve: resolveFn }
}

export async function runLiveAdapter(options: LiveRunOptions): Promise<{ raw: RawLiveRun; events: Array<Record<string, unknown>> }> {
  const { runDir, plan, task, budget, prices } = options
  ensureDir(runDir)
  const eventsPath = join(runDir, "events.raw.jsonl")
  const serverLogPath = join(runDir, "server.redacted.log")
  const transcriptPath = join(runDir, "transcript.json")
  const startedAt = nowIso()
  const t0 = Date.now()
  const errors: string[] = []
  const requests: RequestRec[] = []
  const transcript: RawLiveRun["transcript"] = []
  const rawEvents: Array<Record<string, unknown>> = []
  const stepStarts = new Map<string, { startedAtMs: number; seq: number }>()
  const stepSeqs = new Map<string, number>()
  const reqByMessage = new Map<string, RequestRec>()
  let providerMs = 0
  let foldBlockedMs = 0
  let interrupted = false
  let stopReason: string | null = null
  let forcedCap: "tokens" | "cost" | null = null
  let sessionId: string | null = null
  let finalOutput = ""
  let rawEventsPath: string | null = null
  let toolCalls: ToolCallRec[] = []
  let toolResultTexts: Record<number, string> = {}

  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const auth = authHeader(options.serverPassword)
  const env: Record<string, string> = { ...(plan.env ?? {}) }
  const secretEnv: Record<string, string> = { ...(plan.secretEnv ?? {}) }
  for (const [k, v] of Object.entries(secretEnv)) if (typeof v === "string") env[k] = v

  writeTextSync(eventsPath, "")
  rawEventsPath = eventsPath
  let logLines = ""

  const proc = Bun.spawn([options.opencodeBin, "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: options.repoDir,
    env: { ...env, NO_COLOR: "1" },
    stdout: "pipe",
    stderr: "pipe",
  })

  const readLog = async (stream: ReadableStream<Uint8Array> | undefined) => {
    if (!stream) return
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const text = decoder.decode(value, { stream: true })
      logLines += text
      writeTextSync(serverLogPath, scrubSecrets(logLines, secretEnv))
    }
  }
  void readLog(proc.stdout as ReadableStream<Uint8Array>)
  void readLog(proc.stderr as ReadableStream<Uint8Array>)

  const startedMs = Date.now()
  let ready = false
  while (!ready) {
    if (Date.now() - startedMs > (options.startupTimeoutMs ?? 30_000)) break
    if (proc.exitCode !== null) break
    try {
      const res = await fetch(`${base}/api/session`, { headers: { Authorization: auth } })
      if (res.ok) { ready = true; break }
    } catch {
      // server still starting
    }
    await new Promise((r) => setTimeout(r, 150))
  }

  if (!ready) {
    errors.push("opencode serve did not become ready within startup timeout or exited early")
    try { proc.kill("SIGTERM") } catch {}
    const raw = buildRaw({
      options, requests, transcript, finalOutput, toolCalls, errors, status: "failed",
      reason: errors[0] ?? "server-start-failed", startedAt, t0, providerMs, foldBlockedMs,
      rawEventsPath, managerEvents: [], folds: [], env: Object.fromEntries(Object.entries(plan.env ?? {})),
    })
    writeJsonSync(transcriptPath, transcript)
    return { raw, events: rawEvents }
  }

  // Start raw SSE event capture.
  let promptStarted = false
  let terminalResolved = false
  const terminalSeen = deferred<SessionTerminalOutcome>()
  const settleTerminal = (outcome: SessionTerminalOutcome) => {
    if (terminalResolved) return
    terminalResolved = true
    terminalSeen.resolve(outcome)
  }
  const sseAbort = new AbortController()
  const sseReady = deferred<void>()
  const sseLoop = (async () => {
    try {
      const res = await fetch(`${base}/api/event`, { headers: { Authorization: auth }, signal: sseAbort.signal })
      if (!res.ok || !res.body) throw new Error(`event stream status ${res.status}`)
      sseReady.resolve()
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx: number
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).trim()
          buffer = buffer.slice(idx + 1)
          if (!line || line.startsWith(":")) continue
          const dataLine = line.startsWith("data:") ? line.slice(5).trim() : line
          if (!dataLine) continue
          const safe = scrubSecrets(dataLine, secretEnv)
          writeFileAppend(eventsPath, safe + "\n")
          let evt: Record<string, unknown>
          try { evt = asRecord(JSON.parse(dataLine)) } catch { continue }
          rawEvents.push(asRecord(JSON.parse(safe)))
          const type = asString(evt.type) ?? ""
          const data = asRecord(evt.data)
          const sid = asString(data.sessionID)
          if (type === "session.step.started") {
            const msgId = asString(data.assistantMessageID) ?? `step-${requests.length + 1}`
            const seq = requests.length + 1
            stepSeqs.set(msgId, seq)
            stepStarts.set(msgId, { startedAtMs: Date.now(), seq })
          } else if (type === "session.step.ended") {
            const msgId = asString(data.assistantMessageID) ?? `step-${requests.length + 1}`
            const start = stepStarts.get(msgId)
            const seq = stepSeqs.get(msgId) ?? requests.length + 1
            const usage = usageFrom(data.tokens)
            const recordedCost = moneyUsd(data.cost)
            const cost = computeRequestCost(usage, "main", prices, recordedCost)
            const durationMs = start ? Date.now() - start.startedAtMs : null
            if (durationMs !== null) providerMs += durationMs
            const req: RequestRec = {
              seq,
              kind: "main",
              startedAtMs: start?.startedAtMs ?? Date.now(),
              durationMs,
              providerWaitMs: durationMs,
              blockedMs: 0,
              blockBucket: null,
              promptChars: 0,
              promptTokens: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
              usage,
              contentClass: "foreground",
              overflow: data.finish === "length",
              managerEstimateTokens: null,
              chars4Estimate: null,
              calibration: null,
              costRecordedUsd: recordedCost,
              costFormulaUsd: cost.formulaUsd,
              costLowerBoundUsd: cost.lowerBoundUsd,
              costUsd: cost.usd,
              costComplete: cost.complete,
              modelRoute: options.model.route,
              responseId: msgId,
              error: data.finish === "error" ? "provider step ended with error" : null,
            }
            reqByMessage.set(msgId, req)
            const existingIdx = requests.findIndex((r) => r.responseId === msgId)
            if (existingIdx >= 0) requests[existingIdx] = req
            else requests.push(req)
            // --max-cost-usd binds the formula cost when recording was $0/absent
            // (`computeRequestCost` already folds recorded-0 to formula); an
            // incomplete cost still charges its formula figure, never a free $0.
            budget.charge({ requests: 1, tokens: usageTotal(usage), costUsd: cost.usd ?? cost.formulaUsd ?? cost.lowerBoundUsd ?? 0 })
            if (budget.state.capped && !interrupted) {
              forcedCap = budget.state.capHit
              interrupted = true
              stopReason = `cap:${budget.state.capHit}`
              void postJson(`${base}/api/session/${sessionId}/interrupt`, auth, {})
              await stopSession()
            }
          } else if (type === "session.usage.updated") {
            // Fallback usage signal if step events were absent.
            const usage = usageFrom(data.tokens)
            if (requests.length === 0 && usageTotal(usage) > 0) {
              // Do not double-charge; recorded at step end when available.
            }
          } else if (type === "permission.asked") {
            const requestID = asString(data.requestID ?? data.id ?? data.permissionID)
            if (requestID && sid) void postJson(`${base}/api/session/${sid}/permission/${requestID}/reply`, auth, { decision: "reject", message: "live suite baseline denies tools outside task scope" })
          } else {
            const forThisSession = !sid || !sessionId || sid === sessionId
            const terminal = classifySessionTerminalEvent(type, data)
            if (terminal && forThisSession) {
              if (terminal.kind === "idle" && !promptStarted) {
                // ignore pre-prompt idle status
              } else {
                if (terminal.kind === "execution-failed" || terminal.kind === "execution-interrupted" || terminal.kind === "session-error") {
                  const text = `${terminal.eventType}: ${terminal.failureText ?? terminal.kind}`
                  errors.push(scrubSecrets(text, secretEnv))
                }
                settleTerminal(terminal)
              }
            }
          }
        }
      }
    } catch (err) {
      if (!sseAbort.signal.aborted) errors.push(`event stream error: ${String(err)}`)
      sseReady.resolve()
    }
  })()

  async function stopSession() {
    if (!sessionId) return
    try { await postJson(`${base}/api/session/${sessionId}/interrupt`, auth, {}) } catch {}
  }

  await Promise.race([sseReady.promise, new Promise((r) => setTimeout(r, 3000))])

  let status: RunStatus = "ok"
  let reason: string | null = null

  try {
    const createRes = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `angle-live-${options.runId}`,
        model: { providerID: options.model.provider, id: options.model.id, variant: "medium" },
        location: { directory: options.repoDir },
      }),
    })
    if (!createRes.ok) throw new Error(`create session failed: HTTP ${createRes.status}`)
    const created = asRecord(await createRes.json())
    sessionId = asString(created.id) ?? asString(asRecord(created.data).id)
    if (!sessionId) throw new Error("create session response lacked id")

    promptStarted = true
    const promptPromise = fetch(`${base}/api/session/${sessionId}/prompt`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ text: options.promptText }),
    }).then(async (res) => {
      if (!res.ok) {
        const body = await res.text().catch(() => "")
        const text = `prompt request failed: HTTP ${res.status} ${scrubSecrets(body.slice(0, 300), secretEnv)}`
        errors.push(text)
        if (!terminalResolved) settleTerminal({ kind: "prompt-error", eventType: "prompt-request", failureText: text })
      } else {
        await res.text().catch(() => "")
      }
    }).catch((err) => {
      if (terminalResolved) return
      const text = `prompt request error: ${scrubSecrets(String(err), secretEnv)}`
      errors.push(text)
      settleTerminal({ kind: "prompt-error", eventType: "prompt-request", failureText: text })
    })

    const timeoutMs = options.taskTimeoutMs ?? 30 * 60_000
    const timeout = deferred<"timeout">()
    const timer = setTimeout(() => timeout.resolve("timeout"), timeoutMs)
    const outcome = await Promise.race([terminalSeen.promise, timeout.promise.then(() => "timeout" as const)])
    clearTimeout(timer)

    if (outcome === "timeout") {
      stopReason = stopReason ?? "timeout"
      interrupted = true
      await stopSession()
      status = "failed"
      reason = `task timeout after ${timeoutMs}ms`
    } else if (outcome.kind === "execution-failed" || outcome.kind === "execution-interrupted" || outcome.kind === "session-error" || outcome.kind === "prompt-error") {
      status = "failed"
      reason = `${outcome.eventType}: ${outcome.failureText ?? outcome.kind}`
      interrupted = true
      await stopSession()
    }
    const promptWaitMs = outcome !== "timeout" && outcome.kind !== "execution-succeeded" && outcome.kind !== "idle" ? 500 : 5000
    await Promise.race([promptPromise, new Promise((r) => setTimeout(r, promptWaitMs))])

    // Fetch session messages for transcript and final output.
    try {
      const fetched = await fetchSessionMessages(base, sessionId, auth)
      if (fetched.error === null) {
        const parsed = parseMessages(fetched.messages)
        transcript.push(...parsed.transcript)
        toolCalls = parsed.toolCalls
        toolResultTexts = parsed.toolResultTexts
        finalOutput = parsed.finalOutput
        // Attach tool result token approximations / request sequence where possible.
        for (const tc of toolCalls) {
          if (tc.requestSeq === null && requests.length > 0) tc.requestSeq = requests[requests.length - 1]!.seq
        }
      } else {
        errors.push(`message fetch failed: ${fetched.error}`)
      }
    } catch (err) {
      errors.push(`message fetch error: ${String(err)}`)
    }
  } catch (err) {
    errors.push(String(err))
    status = "failed"
    reason = String(err)
  } finally {
    sseAbort.abort()
    await Promise.race([sseLoop, new Promise((r) => setTimeout(r, 1000))])
    try { proc.kill("SIGTERM") } catch {}
    await Promise.race([proc.exited, new Promise((r) => setTimeout(r, 3000))])
    if (proc.exitCode === null) { try { proc.kill("SIGKILL") } catch {} }
  }

  if (budget.state.capped) {
    status = "capped"
    reason = stopReason ?? `cap:${budget.state.capHit}`
  } else if (status === "ok" && errors.length > 0) {
    status = "failed"
    reason = errors[0] ?? "live runner error"
  }

  const managerEvents = await readManagerEvents(options.plan as CleanEnvPlanLike, options.arm, warnings)
  managerEvents.push(...foldCommitEvents(options.arm, scrubSecrets(logLines, secretEnv), managerEvents.length))
  const folds = foldsFromManager(options.arm, managerEvents, requests)
  const summaryRequests = summaryRequestsFromManager(
    options.arm,
    managerEvents,
    options.prices,
    options.model.route,
    requests.length + 1,
  )
  requests.push(...summaryRequests)
  for (const req of summaryRequests) {
    budget.charge({ requests: 1, tokens: usageTotal(req.usage), costUsd: req.costUsd ?? req.costFormulaUsd ?? req.costLowerBoundUsd ?? 0 })
  }

  const raw = buildRaw({
    options, requests, transcript, finalOutput, toolCalls, toolResultTexts, errors, status, reason,
    startedAt, t0, providerMs, foldBlockedMs, rawEventsPath, managerEvents, folds,
    env: Object.fromEntries(Object.entries(plan.env ?? {})),
  })
  writeJsonSync(join(runDir, "transcript.json"), transcript)
  writeJsonSync(join(runDir, "events.redacted.json"), rawEvents)
  if (errors.length > 0) writeJsonSync(join(runDir, "errors.json"), errors)
  return { raw, events: rawEvents }
}

const warnings: string[] = []

function writeFileAppend(path: string, text: string): void {
  const existing = existsSync(path) ? readFileSync(path, "utf8") : ""
  writeTextSync(path, existing + text)
}

async function postJson(url: string, auth: string, body: unknown): Promise<Response> {
  return await fetch(url, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

/**
 * Every message of a session, oldest first. OpenCode 2.5.1 answers newest first unless asked
 * otherwise and returns at most 200 per page; a cursor carries its own order, so `order` goes
 * with the first page only.
 */
export async function fetchSessionMessages(base: string, sessionId: string, auth: string): Promise<{ messages: unknown[]; error: string | null }> {
  const messages: unknown[] = []
  const seen = new Set<string>()
  let query = "limit=200&order=asc"
  for (;;) {
    const res = await fetch(`${base}/api/session/${sessionId}/message?${query}`, { headers: { Authorization: auth } })
    if (!res.ok) return { messages, error: `HTTP ${res.status}` }
    const body = asRecord(await res.json())
    const page = Array.isArray(body.data) ? body.data : (Array.isArray(body.messages) ? body.messages : [])
    const next = asString(asRecord(body.cursor).next)
    messages.push(...page)
    if (page.length === 0 || !next || seen.has(next)) return { messages, error: null }
    seen.add(next)
    query = `limit=200&cursor=${encodeURIComponent(next)}`
  }
}

export function parseMessages(list: unknown[]): { transcript: RawLiveRun["transcript"]; toolCalls: ToolCallRec[]; finalOutput: string; toolResultTexts: Record<number, string> } {
  const transcript: RawLiveRun["transcript"] = []
  const toolCalls: ToolCallRec[] = []
  let finalOutput = ""
  const toolResultTexts: Record<number, string> = {}
  let toolSeq = 0
  let tMs = 0
  for (const rawMessage of list) {
    const msg = asRecord(rawMessage)
    const role = asString(msg.role) ?? (asString(msg.type) === "assistant" ? "assistant" : "unknown")
    const content = Array.isArray(msg.content) ? msg.content : []
    if (role === "user") {
      for (const item of content) {
        const part = asRecord(item)
        if (part.type === "text" && typeof part.text === "string") {
          tMs += 1
          transcript.push({ role: "user", tMs, kind: "text", text: part.text })
        }
      }
      continue
    }
    if (role !== "assistant") continue
    const msgTexts: string[] = []
    for (const item of content) {
      const part = asRecord(item)
      const kind = asString(part.type)
      if (kind === "text") {
        const text = asString(part.text) ?? ""
        if (text) {
          msgTexts.push(text)
          transcript.push({ role: "assistant", tMs, kind: "text", text })
        }
      } else if (kind === "reasoning") {
        const text = asString(part.text) ?? ""
        if (text) transcript.push({ role: "assistant", tMs, kind: "reasoning", text: text.slice(0, 4000) })
      } else if (kind === "tool" || part.tool || part.name) {
        const state = asRecord(part.state)
        const name = asString(part.name) ?? asString(part.tool) ?? asString(state.name) ?? asString(state.tool) ?? "unknown-tool"
        const input = asRecord(part.input ?? state.input ?? part.args ?? state.args)
        const resultText = stringifyResult(part.result ?? state.output ?? state.result ?? state.error)
        toolSeq += 1
        const id = asString(part.id) ?? asString(part.toolCallId) ?? asString(state.id) ?? `tool-${toolSeq}`
        const sig = stableSig(name, input)
        toolCalls.push({
          seq: toolSeq,
          requestSeq: null,
          id,
          name,
          category: categorizeTool(name),
          input,
          inputSignature: sig,
          resultTokens: resultText ? Math.ceil(resultText.length / 4) : null,
          resultSha: null,
          success: part.isError === true || state.status === "error" ? false : true,
          latencyMs: asNumber(part.latencyMs ?? state.latencyMs),
          replacedByFoldReceipt: false,
          error: asString(part.error ?? state.error),
        })
        toolResultTexts[transcript.length] = resultText
        transcript.push({ role: "assistant", tMs, kind: "tool_call", toolName: name, toolInput: input, toolResultPreview: resultText.slice(0, 500) })
      }
    }
    if (msgTexts.length > 0) finalOutput = msgTexts.join("\n")
  }
  return { transcript, toolCalls, finalOutput, toolResultTexts }
}

function stringifyResult(value: unknown): string {
  if (typeof value === "string") return value
  if (value === null || value === undefined) return ""
  try { return JSON.stringify(value) } catch { return String(value) }
}

function stableSig(name: string, input: Record<string, unknown>): string {
  const keys = Object.keys(input).sort()
  return `${name}:${JSON.stringify(keys.map((k) => [k, input[k]]))}`
}

function toolLeafName(name: string): string {
  const lower = name.trim().toLowerCase()
  const parts = lower.split("__")
  return parts[parts.length - 1] ?? lower
}

export function categorizeTool(name: string): ToolCallRec["category"] {
  const leaf = toolLeafName(name)
  if (leaf === "fold_expand" || leaf === "decompress") return "expand"
  if (leaf === "fold_search" || leaf === "fold_ledger" || leaf === "search_context") return "search"
  if (/^(read|write|edit|patch|apply_patch|glob|grep|shell)$/i.test(leaf)) return "read"
  return "other"
}

function parseLogTimestampMs(line: string): number | null {
  // bili writes local time without a zone; Date.parse reads that form as local time.
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z?)/.exec(line)
  if (!match) return null
  const ms = Date.parse(match[1])
  return Number.isFinite(ms) ? ms : null
}

export function parseManagerText(arm: "folder-frozen" | "folder" | "bili" | "control", text: string, startSeq = 0): ManagerEventRec[] {
  const events: ManagerEventRec[] = []
  if (arm === "control") return events
  let seq = startSeq
  let biliPreflightActive = false
  for (const lineRaw of text.split("\n")) {
    const line = lineRaw.trim()
    if (!line) continue
    if (arm === "folder" || arm === "folder-frozen") {
      let parsed: Record<string, unknown>
      try { parsed = asRecord(JSON.parse(line)) } catch { continue }
      seq += 1
      const kind = asString(parsed.kind ?? parsed.type) ?? "other"
      const detail = parsed.detail ? asRecord(parsed.detail) : parsed
      const tsStr = asString(parsed.ts ?? detail.ts)
      const tsMs = tsStr ? Date.parse(tsStr) : Number.NaN
      const tMs = asNumber(detail.tMs ?? parsed.tMs ?? parsed.timeMs) ?? (Number.isFinite(tsMs) ? tsMs : null)
      events.push({
        seq,
        tMs,
        kind,
        arm,
        tokens: asNumber(detail.tokens ?? parsed.tokens ?? detail.tokensSaved ?? detail.summaryTokens),
        raw: line.slice(0, 1000),
        detail,
      })
      continue
    }
    // bili: structured fold telemetry JSON lines plus proxy/fold-hook log lines.
    // Telemetry lines are prefixed with timestamp/level/session log fields before the JSON object.
    const telemetryStart = line.indexOf('{"schema":"bili.fold.telemetry/v1"')
    if (telemetryStart >= 0 || line.startsWith("{")) {
      const jsonText = telemetryStart >= 0 ? line.slice(telemetryStart) : line
      let parsed: Record<string, unknown>
      try { parsed = asRecord(JSON.parse(jsonText)) } catch { continue }
      if (asString(parsed.schema) !== "bili.fold.telemetry/v1") continue
      const telemetryKind = asString(parsed.kind)
      if (telemetryKind !== "operation" && telemetryKind !== "attempt" && telemetryKind !== "outcome") continue
      seq += 1
      events.push({
        seq,
        tMs: null,
        kind: `bili_fold_${telemetryKind}`,
        arm,
        tokens: null,
        raw: line.slice(0, 1000),
        detail: parsed,
      })
      continue
    }
    const tMs = parseLogTimestampMs(line)
    if (/reached preflight target/i.test(line) && /preflight compress(?:ing)? before forward/i.test(line)) {
      // Blocking preflight starts; subsequent compress/Compressed lines belong to this blocking preflight.
      biliPreflightActive = true
      continue
    }
    const preflightCompressed = /preflight compressed (\d+) range\(s\), ~([\d.]+) tokens saved \(([\d.]+)\s*→\s*([\d.]+)\) in (\d+)ms/i.exec(line)
    if (preflightCompressed) {
      const ranges = Number(preflightCompressed[1])
      const savedExact = Number(preflightCompressed[2])
      const beforeTokens = Number(preflightCompressed[3])
      const afterTokens = Number(preflightCompressed[4])
      const durationMs = Number(preflightCompressed[5])
      seq += 1
      events.push({
        seq, tMs, kind: "preflight_fold", arm, tokens: Math.round(savedExact), raw: line.slice(0, 1000),
        detail: {
          blocking: true,
          trigger: "preflight",
          ranges,
          savedTokens: Math.round(savedExact),
          savedTokensExact: savedExact,
          beforeTokens,
          afterTokens,
          durationMs,
          usageAvailable: false,
          usageTokens: null,
          usageReason: PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
          text: line,
        },
      })
      biliPreflightActive = false
      continue
    }
    if (/\[acp-proxy: compress requested \d+ range\(s\):/.test(line)) {
      seq += 1
      const m = /compress requested (\d+) range\(s\):\s*(.*?)\]/.exec(line)
      events.push({
        seq, tMs, kind: "fold_requested", arm, tokens: null, raw: line.slice(0, 1000),
        detail: {
          count: m ? Number(m[1]) : null,
          ranges: m ? m[2]!.trim() : null,
          text: line,
          ...(biliPreflightActive ? {
            trigger: "preflight",
            blocking: true,
            usageAvailable: false,
            usageTokens: null,
            usageReason: PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
          } : {}),
        },
      })
      continue
    }
    if (/\[acp-proxy: \[Compressed /.test(line)) {
      seq += 1
      const blocksMatch = /→\s*(\d+)\s*block\(s\)/.exec(line)
      const savedMatch = /~\s*(\d+)\s*tokens saved/.exec(line)
      const inner = /\[Compressed (.*?)\s*→/.exec(line)
      const saved = savedMatch ? Number(savedMatch[1]) : null
      events.push({
        seq, tMs, kind: "fold_delivered", arm, tokens: saved, raw: line.slice(0, 1000),
        detail: {
          ranges: inner ? inner[1]!.trim() : null,
          blocks: blocksMatch ? Number(blocksMatch[1]) : null,
          savedTokens: saved,
          text: line,
          ...(biliPreflightActive ? {
            trigger: "preflight",
            blocking: true,
            usageAvailable: false,
            usageTokens: null,
            usageReason: PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
          } : {}),
        },
      })
      continue
    }
    if (/\[fold-hook\] idle\b/i.test(line)) continue
    if (/\[fold-hook\].*synthesized\b/i.test(line)) {
      seq += 1
      events.push({ seq, tMs, kind: "fold_synth", arm, tokens: null, raw: line.slice(0, 1000), detail: { text: line } })
      continue
    }
    if (/\[fold-hook\].*trigger=/i.test(line)) {
      seq += 1
      events.push({ seq, tMs, kind: "fold_hook_trigger", arm, tokens: null, raw: line.slice(0, 1000), detail: { text: line } })
      continue
    }
  }
  return events
}

async function readManagerEvents(plan: CleanEnvPlanLike, arm: "folder-frozen" | "folder" | "bili" | "control", notes: string[]): Promise<ManagerEventRec[]> {
  if (arm === "control") return []
  const candidates: string[] = []
  if (arm === "folder" || arm === "folder-frozen") {
    const folder = asRecord(plan.armConfig[arm] ?? plan.armConfig.folder)
    const opts = asRecord(folder.options)
    const stateDir = asString(opts.stateDir)
    if (stateDir) candidates.push(join(stateDir, "plugin-events.jsonl"))
  } else {
    const stateHome = asString(asRecord(plan.env).XDG_STATE_HOME)
    if (stateHome && existsSync(stateHome)) {
      try {
        const entries = readdirSync(stateHome, { withFileTypes: true })
        for (const e of entries) {
          if (!e.isDirectory()) continue
          const dir = join(stateHome, e.name)
          for (const file of readdirSync(dir)) if (/\.log$|events.*\.jsonl$/i.test(file)) candidates.push(join(dir, file))
        }
      } catch { /* ignore */ }
    }
  }
  let events: ManagerEventRec[] = []
  for (const path of candidates) {
    if (!existsSync(path)) continue
    try {
      const parsed = parseManagerText(arm, readFileSync(path, "utf8"), events.length)
      events = events.concat(parsed)
    } catch (err) {
      notes.push(`manager event read failed for ${path}: ${String(err)}`)
    }
  }
  return events
}

function telemetryIds(detail: Record<string, unknown>): Record<string, unknown> {
  return asRecord(detail.ids)
}

function telemetrySpanMs(detail: Record<string, unknown>): number | null {
  const timing = asRecord(detail.timing)
  const start = asRecord(timing.dispatch ?? timing.planStart)
  const end = asRecord(timing.validationEnd ?? timing.lastBodyByte ?? timing.delivery ?? timing.receipt ?? timing.responseHeaders)
  const startUtc = typeof start.utc === "string" ? Date.parse(start.utc) : null
  const endUtc = typeof end.utc === "string" ? Date.parse(end.utc) : null
  if (startUtc !== null && endUtc !== null && Number.isFinite(startUtc) && Number.isFinite(endUtc)) return Math.max(0, endUtc - startUtc)
  const startMono = asNumber(start.monotonicMs)
  const endMono = asNumber(end.monotonicMs)
  if (startMono !== null && endMono !== null) return Math.max(0, endMono - startMono)
  return null
}

function summaryRequestFromTelemetry(detail: Record<string, unknown>, prices: PriceSheet, modelRoute: string | null, seq: number): RequestRec | null {
  const accounting = asRecord(detail.accounting)
  const inputTotal = asNumber(accounting.inputTotalTokens)
  const cacheHit = asNumber(accounting.cacheHitTokens)
  const cacheMiss = asNumber(accounting.cacheMissTokens)
  const cacheCreation = asNumber(accounting.cacheCreationTokens) ?? 0
  const outputTotal = asNumber(accounting.outputTotalTokens)
  const reasoning = asNumber(accounting.reasoningTokens)
  const uncached = cacheMiss ?? (inputTotal !== null ? Math.max(0, inputTotal - (cacheHit ?? 0) - cacheCreation) : null)
  if (uncached === null) return null
  const usage: UsageRec = {
    inputTokens: uncached,
    outputTokens: outputTotal ?? 0,
    reasoningTokens: reasoning,
    cacheReadTokens: cacheHit ?? 0,
    cacheWriteTokens: cacheCreation,
  }
  if (usageTotal(usage) <= 0) return null
  const recorded = asNumber(accounting.billedCost)
  const cost = computeRequestCost(usage, "summary", prices, recorded)
  const work = asRecord(detail.work)
  const ids = telemetryIds(detail)
  const duration = telemetrySpanMs(detail)
  return {
    seq,
    kind: "summary",
    startedAtMs: 0,
    durationMs: duration,
    providerWaitMs: duration,
    blockedMs: 0,
    blockBucket: null,
    promptChars: 0,
    promptTokens: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
    usage,
    contentClass: "summariser",
    overflow: false,
    managerEstimateTokens: asNumber(work.fullPreparedInputEstimate),
    chars4Estimate: null,
    calibration: null,
    costRecordedUsd: recorded,
    costFormulaUsd: cost.formulaUsd,
    costLowerBoundUsd: cost.lowerBoundUsd,
    costUsd: cost.usd,
    costComplete: cost.complete,
    modelRoute,
    responseId: asString(ids.attemptId ?? ids.operationId),
    error: null,
  }
}

export function summaryRequestsFromManager(
  arm: "folder-frozen" | "folder" | "bili" | "control",
  events: ManagerEventRec[],
  prices: PriceSheet,
  modelRoute: string | null,
  startSeq = 1,
): RequestRec[] {
  const out: RequestRec[] = []
  let seq = startSeq
  if (arm === "folder" || arm === "folder-frozen") {
    for (const ev of events) {
      if (ev.kind !== "usage") continue
      const d = ev.detail
      if (asString(d.call) !== "summary") continue
      const u = asRecord(d.usage)
      const usage: UsageRec = {
        inputTokens: asNumber(u.input) ?? 0,
        outputTokens: asNumber(u.output) ?? 0,
        reasoningTokens: asNumber(u.reasoning),
        cacheReadTokens: asNumber(u.cacheRead) ?? 0,
        cacheWriteTokens: asNumber(u.cacheWrite) ?? 0,
      }
      if (usageTotal(usage) <= 0) continue
      const recorded = asNumber(d.costUsd)
      const cost = computeRequestCost(usage, "summary", prices, recorded)
      const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      const promptChars = asNumber(d.promptChars) ?? 0
      const duration = asNumber(d.ms)
      const outcome = asString(d.outcome)
      out.push({
        seq: seq++,
        kind: "summary",
        startedAtMs: 0,
        durationMs: duration,
        providerWaitMs: duration,
        blockedMs: 0,
        blockBucket: null,
        promptChars,
        promptTokens,
        usage,
        contentClass: "summariser",
        overflow: false,
        managerEstimateTokens: asNumber(d.managerEstimateTokens),
        chars4Estimate: promptChars > 0 ? Math.ceil(promptChars / 4) : null,
        calibration: null,
        costRecordedUsd: recorded,
        costFormulaUsd: cost.formulaUsd,
        costLowerBoundUsd: cost.lowerBoundUsd,
        costUsd: cost.usd,
        costComplete: cost.complete,
        modelRoute,
        responseId: asString(d.foldId ?? d.fold) ?? null,
        error: outcome && outcome !== "answered" ? (asString(d.failure) ?? "summary not answered") : null,
      })
    }
    return out
  }
  if (arm === "bili") {
    const attemptsByOp = new Map<string, Record<string, unknown>[]>()
    const outcomesByOp = new Map<string, Record<string, unknown>[]>()
    const opOrder: string[] = []
    const rememberOp = (op: string) => { if (!opOrder.includes(op)) opOrder.push(op) }
    for (const ev of events) {
      if (ev.kind !== "bili_fold_attempt" && ev.kind !== "bili_fold_outcome") continue
      const op = asString(telemetryIds(ev.detail).operationId) ?? `unknown-${ev.seq}`
      rememberOp(op)
      const map = ev.kind === "bili_fold_attempt" ? attemptsByOp : outcomesByOp
      const list = map.get(op) ?? []
      list.push(ev.detail)
      map.set(op, list)
    }
    for (const op of opOrder) {
      let usedAttempt = false
      for (const att of attemptsByOp.get(op) ?? []) {
        const req = summaryRequestFromTelemetry(att, prices, modelRoute, seq)
        if (req) { out.push(req); seq += 1; usedAttempt = true }
      }
      if (!usedAttempt) {
        for (const outcome of outcomesByOp.get(op) ?? []) {
          const req = summaryRequestFromTelemetry(outcome, prices, modelRoute, seq)
          if (req) { out.push(req); seq += 1 }
        }
      }
    }
  }
  return out
}

/**
 * The first foreground request that carried a fold: the first one whose step starts at or
 * after the delivery. OpenCode 2.5.1 reports a step as started when its response begins, and
 * both managers log a fold before the request that carries it is sent. bili logs it while
 * OpenCode runs the compress tool, inside the step that asked for it: that step is not the
 * carrier. Zero-token steps are bili's own compress steps and reached no provider.
 */
export function pairFoldToFirstMainRequest(deliveredAtMs: number | null, requests: RequestRec[]): number | null {
  if (deliveredAtMs === null || !Number.isFinite(deliveredAtMs)) return null
  const carrier = requests
    .filter((r) => r.kind === "main" && r.promptTokens > 0 && r.startedAtMs > 0 && r.startedAtMs >= deliveredAtMs)
    .sort((x, y) => x.startedAtMs - y.startedAtMs || x.seq - y.seq)[0]
  return carrier?.seq ?? null
}

/** One event per fold the plugin's log says was committed. A turn that commits several folds
 *  writes one notice, so the notices alone cannot say which summaries were used. */
export function foldCommitEvents(arm: ManagerEventRec["arm"], serverLog: string, startSeq = 0): ManagerEventRec[] {
  if (arm !== "folder" && arm !== "folder-frozen") return []
  const tokens = new Set([...serverLog.matchAll(/fold (\S+): committed in /g)].map((m) => m[1]!))
  return [...tokens].map((fold, i) => ({
    seq: startSeq + i + 1, tMs: null, kind: "fold_commit", arm, tokens: null, raw: null, detail: { fold },
  }))
}

export function foldsFromManager(
  arm: "folder-frozen" | "folder" | "bili" | "control",
  events: ManagerEventRec[],
  requests: RequestRec[] = [],
): FoldDetailRec[] {
  if (arm === "control") return []
  const folds: FoldDetailRec[] = []
  const push = (partial: Partial<FoldDetailRec> & { trigger: string; delivered: boolean }) => {
    const attempt = folds.length + 1
    folds.push({
      seq: attempt,
      attempt,
      trigger: partial.trigger,
      triggeredAtRequestSeq: partial.triggeredAtRequestSeq ?? null,
      requested: partial.requested ?? true,
      delivered: partial.delivered,
      deliveredCount: partial.deliveredCount ?? (partial.delivered ? 1 : 0),
      discarded: partial.discarded ?? false,
      pending: partial.pending ?? false,
      refusal: partial.refusal ?? false,
      fault: partial.fault ?? null,
      error: partial.error ?? null,
      hardStop: partial.hardStop ?? false,
      coveredRaw: partial.coveredRaw ?? null,
      coveredTokens: partial.coveredTokens ?? null,
      promptChars: partial.promptChars ?? null,
      promptTokens: partial.promptTokens ?? null,
      targetTokens: partial.targetTokens ?? null,
      boundTokens: partial.boundTokens ?? null,
      outputTokens: partial.outputTokens ?? null,
      summaryTokens: partial.summaryTokens ?? null,
      addedTokens: partial.addedTokens ?? null,
      beforeContext: partial.beforeContext ?? null,
      afterContext: partial.afterContext ?? null,
      grossRemovedTokens: partial.grossRemovedTokens ?? null,
      netReleaseTokens: partial.netReleaseTokens ?? null,
      floorSlope: partial.floorSlope ?? null,
      generateMs: partial.generateMs ?? null,
      commitMs: partial.commitMs ?? null,
      latencyMs: partial.latencyMs ?? null,
      commitResult: partial.commitResult ?? null,
      firstMainRequestSeq: partial.firstMainRequestSeq ?? null,
      managerEstimateTokens: partial.managerEstimateTokens ?? null,
      detail: partial.detail ?? {},
    })
  }
  if (arm === "folder" || arm === "folder-frozen") {
    type FolderAttempt = {
      kind: "summary" | "notice" | "refusal" | "fold_start"
      seq: number
      matched: boolean
      partial: Partial<FoldDetailRec> & { trigger: string; delivered: boolean }
      usageDetail: Record<string, unknown> | null
      noticeDetail: Record<string, unknown> | null
      deliveredAtMs: number | null
      refusalCode: string | null
    }
    const attempts: FolderAttempt[] = []
    let openFoldStarts: number[] = []
    const foldStartsWithUsage = new Set<number>()
    const committed = new Set(events.filter((e) => e.kind === "fold_commit").map((e) => asString(e.detail.fold)))
    const wasCommitted = (a: FolderAttempt) =>
      a.kind === "summary" && !a.matched && a.partial.fault == null && a.usageDetail?.fold != null && committed.has(asString(a.usageDetail.fold))
    // The notice's sizes and rows cover the whole turn, so only one fold of the turn carries them.
    const markCommitted = (a: FolderAttempt, deliveredAtMs: number | null) => {
      a.matched = true
      a.deliveredAtMs = deliveredAtMs
      Object.assign(a.partial, { delivered: true, deliveredCount: 1, pending: false, commitResult: "folded" })
    }
    for (const ev of events) {
      const d = ev.detail
      const noticeKind = ev.kind === "notice" ? asString(d.kind) : null
      if (noticeKind === "fold_start") {
        openFoldStarts.push(ev.seq)
        attempts.push({
          kind: "fold_start", seq: ev.seq, matched: false,
          partial: { trigger: "manager", delivered: false, pending: true, commitResult: "fold_started" },
          usageDetail: null, noticeDetail: d, deliveredAtMs: null, refusalCode: null,
        })
        continue
      }
      if (noticeKind === "fold") {
        // Attach the commit notice to the latest answered summary usage not yet matched.
        const target = [...attempts].reverse().find((a) =>
          a.kind === "summary" && !a.matched &&
          asString(a.usageDetail?.outcome) === "answered" &&
          a.partial.delivered === false && a.partial.fault == null,
        )
        const before = asNumber(d.before)
        const after = asNumber(d.after)
        const removed = before !== null && after !== null ? Math.max(0, before - after) : null
        const fields = {
          delivered: true,
          deliveredCount: 1,
          pending: false,
          coveredRaw: asNumber(d.rows),
          beforeContext: before,
          afterContext: after,
          grossRemovedTokens: removed,
          netReleaseTokens: removed,
          commitResult: "folded",
          noticeDetail: d,
        }
        if (target) {
          target.matched = true
          target.deliveredAtMs = ev.tMs
          Object.assign(target.partial, fields)
        } else {
          attempts.push({
            kind: "notice", seq: ev.seq, matched: true,
            partial: { trigger: "manager", ...fields },
            usageDetail: null, noticeDetail: d, deliveredAtMs: ev.tMs, refusalCode: null,
          })
        }
        for (const a of attempts) if (wasCommitted(a)) markCommitted(a, ev.tMs)
        openFoldStarts = []
        continue
      }
      if (ev.kind === "usage" && asString(d.call) === "summary") {
        if (openFoldStarts.length > 0) foldStartsWithUsage.add(openFoldStarts[openFoldStarts.length - 1]!)
        const u = asRecord(d.usage)
        const outcome = asString(d.outcome) ?? "unknown"
        const usage: UsageRec = {
          inputTokens: asNumber(u.input) ?? 0,
          outputTokens: asNumber(u.output) ?? 0,
          reasoningTokens: asNumber(u.reasoning),
          cacheReadTokens: asNumber(u.cacheRead) ?? 0,
          cacheWriteTokens: asNumber(u.cacheWrite) ?? 0,
        }
        const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
        const ms = asNumber(d.ms)
        const failed = outcome !== "answered"
        attempts.push({
          kind: "summary", seq: ev.seq, matched: false,
          partial: {
            trigger: "manager",
            delivered: false,
            pending: false,
            discarded: false,
            refusal: false,
            fault: failed ? (outcome === "empty" ? "summary-empty" : `summary-${outcome}`) : null,
            error: failed ? (asString(d.failure) ?? `summary outcome ${outcome}`) : null,
            promptChars: asNumber(d.promptChars),
            promptTokens,
            promptTokensFromResponse: promptTokens,
            outputTokens: usage.outputTokens,
            summaryTokens: usage.reasoningTokens === null ? null : usage.outputTokens + usage.reasoningTokens,
            managerEstimateTokens: asNumber(d.managerEstimateTokens),
            generateMs: ms,
            latencyMs: ms,
            commitResult: failed ? `summary-${outcome}` : "answered-uncommitted",
          },
          usageDetail: d, noticeDetail: null, deliveredAtMs: null, refusalCode: null,
        } as FolderAttempt)
        continue
      }
      if (ev.kind === "refusal") {
        const code = asString(d.code) ?? "refusal"
        // Prefer attaching a refusal to an unmatched answered/empty summary attempt in this stretch.
        const target = [...attempts].reverse().find((a) =>
          a.kind === "summary" && !a.matched && !a.partial.delivered && a.partial.refusal !== true &&
          (a.partial.fault == null || a.partial.fault === "summary-empty"),
        )
        if (target) {
          target.matched = true
          target.partial.refusal = true
          target.partial.fault = `refusal:${code}`
          target.partial.error = asString(d.reason ?? d.message ?? d.code)
          target.partial.commitResult = "refused"
          target.refusalCode = code
          target.noticeDetail = d
        } else {
          attempts.push({
            kind: "refusal", seq: ev.seq, matched: true,
            partial: {
              trigger: "manager-refusal", delivered: false, refusal: true,
              fault: code, error: asString(d.reason ?? d.message ?? d.code),
              commitResult: "refused",
            },
            usageDetail: null, noticeDetail: d, deliveredAtMs: null, refusalCode: code,
          })
        }
        openFoldStarts = []
        continue
      }
      if (noticeKind === "fold_stopped") {
        // Stop notices are not attempts; carried as detail on the final attempt if one exists.
        const last = attempts[attempts.length - 1]
        if (last) last.noticeDetail = { ...(last.noticeDetail ?? {}), fold_stopped: d }
      }
    }
    for (const a of attempts) if (wasCommitted(a)) markCommitted(a, null)
    for (const a of attempts) {
      if (a.kind === "fold_start") {
        if (foldStartsWithUsage.has(a.seq)) continue
        a.partial.pending = false
        a.partial.fault = "abandoned:no-summary-usage"
        a.partial.error = "fold_start recorded without any summary usage event"
        a.partial.commitResult = "abandoned"
      } else if (a.kind === "summary" && !a.matched && !a.partial.delivered && a.partial.fault == null) {
        a.partial.fault = "not-committed"
        a.partial.error = "summary answered but no fold commit notice was recorded"
        a.partial.commitResult = "not-committed"
      }
    }
    for (const a of attempts) {
      // A start that led to a summary is that summary's attempt, not one of its own.
      if (a.kind === "fold_start" && foldStartsWithUsage.has(a.seq)) continue
      const usageDetail = a.usageDetail
      const promptTokens = asNumber(usageDetail?.usage ? asRecord(usageDetail.usage).input : null) ?? null
      const detail: Record<string, unknown> = {
        ...(usageDetail ?? {}),
        ...(a.noticeDetail ?? {}),
        reconciliation: {
          source: "folder plugin-events.jsonl",
          attemptKind: a.kind,
          eventSeq: a.seq,
          summaryOutcome: usageDetail ? asString(usageDetail.outcome) : null,
          refusalCode: a.refusalCode,
          note: a.kind === "fold_start" ? "fold_start only; no summary usage recorded"
            : a.partial.delivered ? "summary usage matched to fold commit notice by event order"
            : "attempt did not commit to a delivered fold",
        },
      }
      // Preserve promptTokens as recorded usage prompt tokens (not promptChars).
      const firstMainRequestSeq = a.partial.delivered
        ? (a.partial.firstMainRequestSeq ?? pairFoldToFirstMainRequest(a.deliveredAtMs, requests))
        : null
      const merged = { ...a.partial, firstMainRequestSeq, detail }
      if (a.partial.promptTokens == null && promptTokens !== null) merged.promptTokens = null
      push(merged as Partial<FoldDetailRec> & { trigger: string; delivered: boolean })
    }
    return folds
  }
  // bili: count [Compressed] deliveries and failed fold-hook telemetry outcomes separately.
  for (const ev of events) {
    if (ev.kind === "fold_delivered") {
      const d = ev.detail
      const saved = asNumber(d.savedTokens)
      push({
        trigger: asString(d.trigger) ?? "compress-tool",
        delivered: true,
        deliveredCount: 1,
        coveredRaw: null,
        grossRemovedTokens: saved,
        netReleaseTokens: saved,
        commitResult: "Compressed",
        firstMainRequestSeq: pairFoldToFirstMainRequest(ev.tMs, requests),
        detail: d,
      })
    } else if (ev.kind === "bili_fold_outcome") {
      const d = ev.detail
      const result = asRecord(d.result)
      const status = asString(result.status)
      if (status === "failed" || status === "discarded") {
        const work = asRecord(d.work)
        push({
          trigger: asString(work.trigger) ?? "fold-hook",
          delivered: false,
          discarded: result.discardReason !== null && result.discardReason !== undefined,
          refusal: result.refusalReason !== null && result.refusalReason !== undefined,
          fault: asString(result.failureKind ?? result.discardReason ?? result.refusalReason ?? status) ?? status,
          error: asString(result.discardReason ?? result.refusalReason ?? result.failureKind) ?? status,
          hardStop: false,
          coveredRaw: asNumber(asRecord(result.committedCoverage).messageCount),
          coveredTokens: asNumber(work.selectedRangeTokens),
          commitResult: status,
          detail: d,
        })
      }
    }
  }
  return folds
}

export function isProviderQuotaRefusalText(text: string): boolean {
  if (!text) return false
  return /(?:\bHTTP\s*429\b|\bstatus\s*[:=]?\s*429\b|\b429\b.*(?:quota|rate|limit)|\b2056\b|\bquota\b|insufficient_quota|quota_exceeded|provider quota)/i.test(text)
}

export function classifyProviderQuotaRefusal(status: RunStatus, reason: string | null, errors: string[]): boolean {
  if (status !== "failed") return false
  return isProviderQuotaRefusalText([reason ?? "", ...errors].join("\n"))
}

/** The blocked time a run reports. Folder uses the waits its own admissions measured;
 * other arms keep the caller's value. */
export function foldBlockedFor(input: { arm: LiveRunOptions["arm"]; waiting: WaitingEvidenceRec; fallback: number }): number {
  if (input.arm === "folder" && input.waiting.state === "measured") return input.waiting.waitedMs ?? 0
  return input.fallback
}

function buildRaw(input: {
  options: LiveRunOptions
  requests: RequestRec[]
  transcript: RawLiveRun["transcript"]
  finalOutput: string
  toolResultTexts?: Record<number, string>
  toolCalls: ToolCallRec[]
  errors: string[]
  status: RunStatus
  reason: string | null
  startedAt: string
  t0: number
  providerMs: number
  foldBlockedMs: number
  rawEventsPath: string | null
  managerEvents: ManagerEventRec[]
  folds: FoldDetailRec[]
  env: Record<string, string>
}): RawLiveRun {
  const { options } = input
  const wallMs = Date.now() - input.t0
  const providerMs = Math.min(input.providerMs, wallMs)
  const waiting = extractWaitingEvidence({ arm: options.arm, managerEvents: input.managerEvents })
  const foldBlockedMs = foldBlockedFor({ arm: options.arm, waiting, fallback: input.foldBlockedMs })
  const localMs = Math.max(0, wallMs - providerMs - foldBlockedMs)
  const { rawRunTokenTotals, buildExtension5 } = require_ext()
  const base: RawLiveRun = {
    schema_version: "angle-suite.live.raw.v1",
    run_id: options.runId,
    schedule_id: options.scheduleId,
    arm: options.arm,
    task: options.task.id,
    repeat: options.repeat,
    order_index: options.orderIndex,
    mode: "live",
    status: input.status,
    reason: input.reason,
    startedAt: input.startedAt,
    endedAt: nowIso(),
    wallMs,
    providerMs,
    localMs,
    foldBlockedMs,
    foldBlockedBuckets: foldBlockedMs > 0 ? { manager: foldBlockedMs } : {},
    requests: input.requests,
    folds: input.folds,
    toolCalls: input.toolCalls,
    managerEvents: input.managerEvents,
    transcript: input.transcript,
    rawEventsPath: input.rawEventsPath,
    finalOutput: input.finalOutput,
    errors: input.errors,
    env: Object.fromEntries(Object.entries(input.env).filter(([k]) => !/key|secret|password|token/i.test(k) || /TOKEN_MAX/i.test(k))),
    fixture: options.fixture,
    caps: options.caps,
    model: { ...options.model, recordedRoute: null },
    configSummary: {
      effectiveConstants: asRecord(options.plan.armConfig[options.arm]),
      cleanConfigPath: "evidence/config.redacted.json",
    },
    status_final: input.status,
    extension5: {} as RawLiveRun["extension5"],
    shortening: extractShorteningEvidence({
      arm: options.arm,
      managerEvents: input.managerEvents,
      transcript: input.transcript,
      errors: input.errors,
      reason: input.reason,
      finalOutput: input.finalOutput,
      toolCalls: input.toolCalls,
      toolResultTexts: input.toolResultTexts,
    }),
    waiting,
    seed: options.seed,
  }
  base.extension5 = buildExtension5(base)
  void rawRunTokenTotals
  if (classifyProviderQuotaRefusal(input.status, input.reason, input.errors)) {
    base.status = "invalid"
    base.status_final = "invalid"
    base.reason = `provider quota refusal (HTTP 429 / quota): ${input.reason ?? input.errors[0] ?? "quota refusal"}`
  }
  return base
}

// Lazy require-free static import helper to avoid a cycle when types are loaded in tests.
import { buildExtension5 as _buildExtension5, rawRunTokenTotals as _rawRunTokenTotals } from "./extension"
function require_ext() {
  return { buildExtension5: _buildExtension5, rawRunTokenTotals: _rawRunTokenTotals }
}
