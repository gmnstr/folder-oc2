#!/usr/bin/env bun
// End-to-end run of folder-oc2 inside a real OpenCode server, against a stub provider.
//
//   bun tools/e2e/run.ts --opencode ~/.local/lib/oc2/opencode-2.5.1 --stub
//
// What it does, in order:
//   1. Builds an isolated HOME, XDG directories, a session directory and a state
//      directory under one temporary root. Nothing is read from the user's own config.
//   2. Starts an OpenCode server on 127.0.0.1 on a free port with a clean environment,
//      loading this checkout's plugin with `nativeCompaction: "off"`.
//   3. Starts a stub OpenAI-compatible provider. It records every request body with
//      its send and finish times, answers ordinary turns with a short text, answers a
//      fold request (recognised by the daemon's own prompt text) after a configurable
//      delay, and answers a `CALL_TOOL <name> <json>` user message with a tool call.
//   4. Drives one session with long, seeded turns, each carrying its own marker, until
//      a fold starts. While the summary is in flight it keeps sending turns.
//   5. Checks eight verdicts from the recorded evidence, restarts the server and
//      checks that the session continues with the same fold, then scans the server log.
//
// The report holds counts, times, ids and hashes only. Message text stays in the
// temporary root, which is removed at the end unless `--keep` is given.
//
// It stops only the processes it started, by the handle it got from spawning them.
//
// Options:
//   --opencode <binary>   OpenCode binary (default ~/.local/lib/oc2/opencode-2.5.1)
//   --daemon <binary>     folder-oc2d (default project/target/debug/folder-oc2d)
//   --model provider/id   only `stub/m` is wired in this version
//   --stub                same as --model stub/m
//   --turns <n>           most turns before the fold must have started (default 20)
//   --fold-delay-ms <n>   how long the stub holds a fold answer (default 8000)
//   --turn-chars <n>      size of each seeded turn in characters (default 1500)
//   --keep                keep the temporary root for inspection

import { createHash, randomBytes } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { join, resolve } from "node:path"

const CHECKOUT = resolve(import.meta.dir, "../..")
const PLUGIN_DIR = join(CHECKOUT, "plugin")

// Fixed strings from the daemon's own fold prompt (project/src/fold_prompt.rs). The stub
// recognises a fold request by them, not by any harness-side marker.
const FOLD_MARK = "Summarise the conversation section below"
const MERGE_MARK = "Merge the summaries below into one summary"
const PROMPT_OPENING = "This is an internal request from the context manager"
/** The stub model's output limit. Under the plugin's 8,192 floor and the 12,000 allowance, so
 * a request that ignores the catalogue is seen. */
const MODEL_OUTPUT = 8000
const ENVELOPE_HEAD = "Condensed record of earlier conversation"

type Opts = {
  opencode: string
  daemon: string
  model: string
  turns: number
  foldDelayMs: number
  turnChars: number
  contextLimit: number
  profile: string
  policy: string | null
  handoff: "on" | "off"
  keep: boolean
}

function parseArgs(argv: string[]): Opts {
  const get = (name: string, fallback: string | null): string | null => {
    const at = argv.indexOf(`--${name}`)
    if (at >= 0) {
      const value = argv[at + 1]
      if (value === undefined || value.startsWith("--")) throw new Error(`--${name} needs a value`)
      return value
    }
    return fallback
  }
  const stub = argv.includes("--stub")
  const model = get("model", stub ? "stub/m" : null)
  if (model === null) throw new Error("give --stub or --model provider/id")
  if (model !== "stub/m") {
    throw new Error(`--model ${model}: only stub/m is wired in this version; a real model needs the recording relay`)
  }
  const num = (name: string, fallback: number) => {
    const value = Number(get(name, String(fallback)))
    if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`)
    return value
  }
  return {
    opencode: resolve(get("opencode", join(homedir(), ".local/lib/oc2/opencode-2.5.1"))!),
    daemon: resolve(get("daemon", join(CHECKOUT, "project/target/debug/folder-oc2d"))!),
    model,
    turns: num("turns", 40),
    foldDelayMs: num("fold-delay-ms", 8000),
    turnChars: num("turn-chars", 12000),
    contextLimit: num("context-limit", 140000),
    profile: get("profile", "default")!,
    policy: get("policy", null),
    handoff: get("handoff", "off") === "on" ? "on" : "off",
    keep: argv.includes("--keep"),
  }
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16)
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const started = performance.now()
const now = () => Math.round(performance.now() - started)

/** A free loopback port: bind port 0, read it, release it. */
function freePort(): number {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") })
  const port = probe.port
  probe.stop(true)
  return port!
}

/** Seeded text: the same seed always yields the same bytes, so hashes can be compared. */
function seededText(seed: string, chars: number): string {
  const words = ("alpha bravo cedar delta ember fjord gamma harbor iris juniper kestrel lumen maple " +
    "nickel onyx pilot quartz river summit tundra umber valley willow xenon yarrow zephyr " +
    "archive binder cursor draft export folder grant handle index journal kernel ledger merge " +
    "namespace origin packet quota render sample token unit vector window yield").split(" ")
  let state = Number.parseInt(sha(seed), 16) >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out: string[] = []
  let length = 0
  while (length < chars) {
    const word = words[Math.floor(next() * words.length)]!
    out.push(word)
    length += word.length + 1
  }
  return out.join(" ")
}

type Record = {
  n: number
  kind: "fold" | "primary" | "tool"
  t0: number
  t1: number
  bytes: number
  sha: string
  /** Sorted tool names joined by commas: the tool list, not the schema text. */
  tools: string
}

function listLogs(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => name.endsWith(".log")).map((name) => join(dir, name))
  } catch {
    return []
  }
}

/** The rows of a request body: every message except tool output, as plain text. */
function rows(raw: string): string {
  try {
    const body = JSON.parse(raw)
    return (body.messages ?? []).filter((m: any) => m.role !== "tool").map((m: any) => textOf(m)).join("\n")
  } catch {
    return raw
  }
}

/** One page of a fold_expand answer: its body, the digest its footer names, and the call that fetches the next page. */
function expandPart(content: string): { body: string; digest: string | null; next: Record<string, unknown> | null } {
  const footerAt = content.lastIndexOf("\n\n[Expansion part")
  if (footerAt < 0) return { body: content, digest: null, next: null }
  const body = content.slice(content.indexOf("\n\n") + 2, footerAt)
  const footer = content.slice(footerAt + 2)
  const digest = /sha256 of UTF-16LE ([0-9a-f]{64})/.exec(footer)?.[1] ?? null
  const call = /Continue with fold_expand\((\{[^\n]*\})\)/.exec(footer)?.[1]
  return { body, digest, next: call === undefined ? null : JSON.parse(call) }
}

/** A turn's text opens with its marker and a space; a bare substring would also match `turn1` inside `turn10`. */
const has = (text: string, marker: string) => text.includes(`${marker} `)

function textOf(message: any): string {
  if (!message) return ""
  if (typeof message.content === "string") return message.content
  if (Array.isArray(message.content)) return message.content.map((part: any) => part?.text ?? "").join("")
  return ""
}

async function main() {
  const opts = parseArgs(Bun.argv.slice(2))
  const runTag = randomBytes(4).toString("hex")
  const password = randomBytes(12).toString("hex")
  const root = mkdtempSync(join(tmpdir(), "oc2-e2e-"))
  const dirs = {
    home: join(root, "home"),
    config: join(root, "home", ".config"),
    data: join(root, "home", ".local", "share"),
    state: join(root, "home", ".local", "state"),
    cache: join(root, "home", ".cache"),
    tmp: join(root, "tmp"),
    work: join(root, "work"),
    stateDir: join(root, "folder-state"),
    requests: join(root, "requests"),
  }
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true })
  mkdirSync(join(dirs.config, "opencode"), { recursive: true })

  // The default is the plugin's own profile (`default`). A file given with --policy replaces it.
  const policyOption = opts.policy === null ? {} : { settingsFile: resolve(opts.policy) }

  const stubRecords: Record[] = []
  const primaryWindow: Array<{ marker: string; t0: number; n: number }> = []
  const foldWindows: Array<{ t0: number; t1: number | null; n: number }> = []
  let stubCount = 0
  const stubSummaryTag = `STUB-SUMMARY-${runTag}`

  const stub = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const t0 = now()
      const raw = await req.text()
      const n = ++stubCount
      writeFileSync(join(dirs.requests, `${n}.json`), raw)
      let body: any = {}
      try {
        body = JSON.parse(raw)
      } catch {
        body = {}
      }
      const messages: any[] = body.messages ?? []
      const last = messages.at(-1)
      const tools = (body.tools ?? []).map((tool: any) => tool?.function?.name ?? tool?.name ?? "").sort().join(",")
      const isFold = raw.includes(FOLD_MARK) || raw.includes(MERGE_MARK) || raw.includes(PROMPT_OPENING)
      const kind: Record["kind"] = isFold ? "fold" : last?.role === "tool" ? "tool" : "primary"
      if (isFold) {
        foldWindows.push({ t0, t1: null, n })
        await sleep(opts.foldDelayMs)
      }
      const lastText = textOf(last)
      let reply: { text?: string; call?: { name: string; arguments: string } }
      if (isFold) {
        reply = {
          text: `Constraints:\n- none\nEnd constraints.\nGoal: e2e stub goal.\nIndex:\n- ${stubSummaryTag} covers earlier turns.\n`,
        }
      } else if (kind === "primary" && lastText.includes("CALL_TOOL ")) {
        const match = /CALL_TOOL (\S+) (\{[\s\S]*\})/.exec(lastText)
        reply = match ? { call: { name: match[1]!, arguments: match[2]! } } : { text: `answer ${n}` }
      } else {
        reply = { text: `answer ${n}` }
      }
      const record: Record = { n, kind, t0, t1: 0, bytes: raw.length, sha: sha(raw), tools }
      stubRecords.push(record)
      if (isFold) {
        const window = foldWindows.find((item) => item.n === n)
        if (window) window.t1 = now()
      }
      const base = { id: `c${n}`, object: "chat.completion.chunk", created: 1, model: "m" }
      const chunk = (choice: unknown) => `data: ${JSON.stringify({ ...base, choices: [choice] })}\n\n`
      let sse = ""
      if (reply.call) {
        sse +=
          chunk({
            index: 0,
            delta: {
              role: "assistant",
              tool_calls: [
                {
                  index: 0,
                  id: `call_${n}`,
                  type: "function",
                  function: { name: reply.call.name, arguments: reply.call.arguments },
                },
              ],
            },
            finish_reason: null,
          }) + chunk({ index: 0, delta: {}, finish_reason: "tool_calls" })
      } else {
        sse +=
          chunk({ index: 0, delta: { role: "assistant", content: reply.text }, finish_reason: null }) +
          chunk({ index: 0, delta: {}, finish_reason: "stop" })
      }
      // Usage with cached tokens, so the count reader sees the provider's field. The
      // cached share is a fixed fraction of the prompt, after the first request.
      const promptTokens = Math.ceil(raw.length / 4)
      const cached = n > 1 ? Math.floor(promptTokens * 0.5) : 0
      sse += `data: ${JSON.stringify({ ...base, choices: [], usage: { prompt_tokens: promptTokens, completion_tokens: 8, total_tokens: promptTokens + 8, prompt_tokens_details: { cached_tokens: cached } } })}\n\n`
      sse += "data: [DONE]\n\n"
      record.t1 = now()
      return new Response(sse, { headers: { "content-type": "text/event-stream" } })
    },
  })
  const stubBase = `http://127.0.0.1:${stub.port}`

  const config = {
    plugins: [
      {
        package: PLUGIN_DIR,
        options: {
          backend: opts.daemon,
          stateDir: dirs.stateDir,
          ...policyOption,
          ...(opts.policy === null ? { profile: opts.profile } : {}),
          contextLimit: opts.contextLimit,
          nativeCompaction: "off",
          handoff: opts.handoff,
        },
      },
    ],
    model: "stub/m",
    compaction: { auto: false },
    providers: {
      stub: {
        name: "stub",
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: `${stubBase}/v1`, apiKey: "e2e-stub-key" },
        models: {
          m: {
            name: "m",
            limit: { context: 200000, output: MODEL_OUTPUT },
            capabilities: { tools: true, input: ["text"], output: ["text"] },
          },
        },
      },
    },
  }
  writeFileSync(join(dirs.config, "opencode", "opencode.json"), JSON.stringify(config, null, 2))

  const logPath = join(root, "server.log")
  const env: Record<string, string> = {
    PATH: "/usr/bin:/bin",
    HOME: dirs.home,
    XDG_CONFIG_HOME: dirs.config,
    XDG_DATA_HOME: dirs.data,
    XDG_STATE_HOME: dirs.state,
    XDG_CACHE_HOME: dirs.cache,
    TMPDIR: dirs.tmp,
    OPENCODE_SERVER_PASSWORD: password,
  }
  const port = freePort()
  const base = `http://127.0.0.1:${port}`
  const auth = `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`
  let server: ReturnType<typeof Bun.spawn> | null = null

  const start = async () => {
    server = Bun.spawn([opts.opencode, "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
      cwd: dirs.work,
      env,
      stdout: Bun.file(logPath),
      stderr: Bun.file(logPath),
    })
    for (let i = 0; i < 120; i++) {
      try {
        const response = await fetch(`${base}/api/session`, { headers: { authorization: auth } })
        if (response.ok) return
      } catch {
        // not listening yet
      }
      await sleep(250)
    }
    throw new Error("the server did not answer within 30 seconds")
  }
  const stop = async () => {
    if (server === null) return
    server.kill("SIGTERM")
    const exited = await Promise.race([server.exited.then(() => true), sleep(10000).then(() => false)])
    if (!exited) server.kill("SIGKILL")
    await server.exited
    server = null
  }
  const api = async (method: string, path: string, body?: unknown): Promise<string> => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: auth, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(180000),
    })
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`)
    return text
  }
  const waitFor = async (check: () => boolean, label: string, timeoutMs = 120000) => {
    const deadline = performance.now() + timeoutMs
    while (!check()) {
      if (performance.now() > deadline) throw new Error(`timed out waiting for ${label}`)
      await sleep(100)
    }
  }

  let sessionID = ""
  const turnTexts = new Map<string, string>()
  // The first primary request whose body carries the turn's text is the one that sent it.
  const sendText = async (marker: string, text: string) => {
    turnTexts.set(marker, text)
    const sentAt = now()
    await api("POST", `/api/session/${sessionID}/prompt`, { text, prompt: { text } })
    const carries = (r: Record) => r.kind === "primary" && readRequest(r.n).includes(JSON.stringify(text).slice(1, -1))
    await waitFor(() => stubRecords.some(carries), `the primary request for ${marker}`)
    const record = stubRecords.find(carries)!
    primaryWindow.push({ marker, t0: record.t0, n: record.n })
    return { n: record.n, sentAt, sentRequest: record.t0, reply: record.t1 }
  }
  const readRequest = (n: number) => readFileSync(join(dirs.requests, `${n}.json`), "utf8")
  const turnBody = (marker: string) => `${marker} ${seededText(`${runTag}:${marker}`, opts.turnChars)}`
  const primaryOf = (text: string) =>
    stubRecords.find((r) => r.kind === "primary" && readRequest(r.n).includes(JSON.stringify(text).slice(1, -1)))
  const postTurn = async (marker: string, text: string) => {
    turnTexts.set(marker, text)
    await api("POST", `/api/session/${sessionID}/prompt`, { text, prompt: { text } })
  }
  /** Runs one tool through the stub and returns the tool output the next request carried. */
  const callTool = async (name: string, args: Record<string, unknown>) => {
    const before = stubRecords.length
    await postTurn(`call-${name}`, `CALL_TOOL ${name} ${JSON.stringify(args)}`)
    await waitFor(() => stubRecords.slice(before).some((r) => r.kind === "tool"), `the ${name} result`)
    const record = stubRecords.slice(before).find((r) => r.kind === "tool")!
    // The request carries the whole history, so only its last message is this call's output.
    const last = (JSON.parse(readRequest(record.n)).messages ?? []).at(-1)
    return last?.role === "tool" ? textOf(last) : ""
  }
  const readEvents = (): any[] => {
    try {
      return readFileSync(join(dirs.stateDir, "plugin-events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    } catch {
      return []
    }
  }
  const awaitPrimary = async (marker: string, text: string) => {
    await waitFor(() => primaryOf(text) !== undefined, `the primary request for ${marker}`)
    const record = primaryOf(text)!
    primaryWindow.push({ marker, t0: record.t0, n: record.n })
    return record
  }
  const sendTurn = (index: number, label = "turn") => {
    const marker = `E2E-${runTag}-${label}${index}`
    return sendText(marker, `${marker} ${seededText(`${runTag}:${marker}`, opts.turnChars)}`)
  }

  const verdicts: Record<string, { verdict: string; evidence: Record<string, unknown> }> = {}
  const notAvailable = (reason: string, extra: Record<string, unknown> = {}) => ({
    verdict: "not available",
    evidence: { reason, ...extra },
  })
  let exitCode = 0
  try {
    await start()
    const created = await api("POST", "/api/session", {
      location: { directory: dirs.work },
      model: { providerID: "stub", id: "m" },
    })
    sessionID = /"id":"(ses_[A-Za-z0-9]+)"/.exec(created)?.[1] ?? ""
    if (!sessionID) throw new Error("the session was not created")

    // Turns until a fold starts. On this base the fold runs inside the request of the turn
    // that proposed it, so that turn is held. Posting the next turns while it is held shows
    // whether the foreground is blocked by the summary.
    let index = 0
    let extras = 0
    while (index < opts.turns) {
      index++
      const marker = `E2E-${runTag}-turn${index}`
      const text = turnBody(marker)
      const foldsBefore = foldWindows.length
      await postTurn(marker, text)
      await waitFor(
        () => primaryOf(text) !== undefined || foldWindows.length > foldsBefore,
        `turn ${index} to reach the provider`,
      )
      const inFlight = foldWindows.length > foldsBefore && foldWindows.at(-1)!.t1 === null
      const extraTexts: Array<{ marker: string; text: string }> = []
      if (inFlight) {
        while (extras < 3 && foldWindows.at(-1)!.t1 === null) {
          extras++
          const extra = `E2E-${runTag}-during-fold${extras}`
          extraTexts.push({ marker: extra, text: turnBody(extra) })
          await postTurn(extra, extraTexts.at(-1)!.text)
        }
      }
      await awaitPrimary(marker, text)
      for (const extra of extraTexts) await awaitPrimary(extra.marker, extra.text)
      if (foldWindows.some((item) => item.t1 !== null)) break
    }
    // The first fold that finished: another may already be running.
    const fold = foldWindows.find((item) => item.t1 !== null)
    // The commit reaches the provider on the next request, so one more turn carries it.
    if (fold && fold.t1 !== null) {
      index++
      await sendTurn(index, "post-commit")
      // One more primary request after the commit, so verdict 3 has a later request to grade.
      index++
      await sendTurn(index, "post-commit-next")
      // Under the handoff the old view stays until the next fold's summary call has primed the
      // new one, so the summary reaches the conversation some turns later.
      const carried = () => stubRecords.some((r) => r.kind === "primary" && rows(readRequest(r.n)).includes(ENVELOPE_HEAD))
      while (opts.handoff === "on" && !carried() && index < opts.turns) {
        index++
        await sendTurn(index, "post-commit-more")
      }
      if (opts.handoff === "on") await sendTurn(index + 1, "post-commit-next")
    }

    // The first request after the commit that carries the summary.
    const committed = stubRecords.find((r) => r.kind === "primary" && rows(readRequest(r.n)).includes(ENVELOPE_HEAD))
    const folded = fold !== undefined && fold.t1 !== null && committed !== undefined
    // Covered: turns sent before the commit request whose rows that request no longer carries.
    const coveredMarkers = primaryWindow
      .filter((item) => committed !== undefined && item.n < committed.n && !has(rows(readRequest(committed.n)), item.marker))
      .map((item) => item.marker)
    const handle = committed ? /blk:[A-Za-z0-9_-]+/.exec(readRequest(committed.n))?.[0] ?? "" : ""
    verdicts["1_fold_committed"] = folded
      ? {
          verdict: "pass",
          evidence: {
            fold_requests: foldWindows.length,
            fold_held_ms: fold!.t1! - fold!.t0,
            commit_request_n: committed!.n,
            handle_sha: sha(handle),
          },
        }
      : { verdict: "fail", evidence: { fold_requests: foldWindows.length, summary_seen: committed !== undefined } }

    // (2) A foreground request sent while the summary was in flight.
    const sentDuring = primaryWindow.filter((item) => item.marker.includes("during-fold"))
    if (!folded) verdicts["2_foreground_before_summary_done"] = { verdict: "fail", evidence: {} }
    else if (sentDuring.length === 0) {
      verdicts["2_foreground_before_summary_done"] = notAvailable("no turn was sent while the summary was in flight")
    } else {
      const inFlight = sentDuring.filter((item) => item.t0 < fold!.t1!)
      verdicts["2_foreground_before_summary_done"] =
        inFlight.length > 0
          ? {
              verdict: "pass",
              evidence: {
                foreground_requests_sent_while_summary_running: inFlight.length,
                summary_start_ms: fold!.t0,
                summary_end_ms: fold!.t1,
                first_request_ms_before_summary_end: fold!.t1! - inFlight[0]!.t0,
              },
            }
          : notAvailable(
              "the turn sent while the summary was in flight was sent only after the summary finished",
              { wait_ms_after_summary_end: sentDuring[0]!.t0 - fold!.t1! },
            )
    }

    // (3) Turns sent while the summary ran must stay verbatim in every request from their own on,
    // until a later fold covers them: that is, while the request carries no block, or only the
    // blocks the first commit brought.
    const blocksIn = (n: number) => [...new Set(rows(readRequest(n)).match(/checkpoint [^\n]*?blk:\d+|blk:\d+/g) ?? [])].sort().join()
    const firstBlocks = committed ? blocksIn(committed.n) : ""
    const later = stubRecords.filter((r) => r.kind === "primary" && committed && (r.n < committed.n || blocksIn(r.n) === firstBlocks))
    const sentAs = (marker: string) => primaryWindow.find((item) => item.marker === marker)!.n
    const windowMarkers = primaryWindow.filter((item) => item.marker.includes("during-fold") && folded && item.t0 >= fold!.t0 && item.t0 < fold!.t1!).map((item) => item.marker)
    if (!folded) verdicts["3_turns_during_summary_verbatim"] = { verdict: "fail", evidence: {} }
    else if (windowMarkers.length === 0) {
      verdicts["3_turns_during_summary_verbatim"] = notAvailable("no turn was sent during the summary, see verdict 2")
    } else {
      const verbatim = windowMarkers.filter((marker) =>
        later.filter((r) => r.n >= sentAs(marker)).every((r) => rows(readRequest(r.n)).includes(turnTexts.get(marker)!)),
      )
      verdicts["3_turns_during_summary_verbatim"] = {
        verdict: verbatim.length === windowMarkers.length && later.some((r) => r.n >= committed!.n) ? "pass" : "fail",
        evidence: { turns_sent_during_summary: windowMarkers.length, verbatim_in_all_later_requests: verbatim.length, later_requests: later.length },
      }
    }

    // (4) A later request carries the summary in place of the covered rows.
    if (!folded) verdicts["4_later_request_carries_summary"] = { verdict: "fail", evidence: {} }
    else {
      const body = rows(readRequest(committed!.n))
      const coveredPresent = coveredMarkers.filter((marker) => has(body, marker)).length
      verdicts["4_later_request_carries_summary"] = {
        verdict: body.includes(ENVELOPE_HEAD) && coveredPresent === 0 ? "pass" : "fail",
        evidence: {
          request_n: committed!.n,
          envelope_present: body.includes(ENVELOPE_HEAD),
          covered_rows: coveredMarkers.length,
          covered_rows_still_in_request: coveredPresent,
          request_bytes: body.length,
        },
      }
    }

    // (5) fold_expand returns the original bytes of a covered row, page by page. Each page's
    // body must match the digest its footer names, and the rows must be found in order.
    if (!folded || !handle || coveredMarkers.length === 0) {
      verdicts["5_fold_expand_original_bytes"] = { verdict: "fail", evidence: { reason: "no covered row to expand" } }
    } else {
      const marker = coveredMarkers[0]!
      const text = turnTexts.get(marker)!
      const bodies: string[] = []
      const digests: Array<string | null> = []
      let args: Record<string, unknown> | null = { handle, depth: "full" }
      for (let page = 0; args !== null && page < 12; page++) {
        const part = expandPart(await callTool("fold_expand", args))
        bodies.push(part.body)
        digests.push(part.digest)
        args = part.next
      }
      const joined = bodies.join("")
      // The footer digest covers the whole page: the UTF-16LE text of all its parts, in order.
      const pageDigest = createHash("sha256").update(Buffer.from(joined, "utf16le")).digest("hex")
      const digestOk = digests.every((digest) => digest === pageDigest)
      const at = joined.indexOf(text)
      verdicts["5_fold_expand_original_bytes"] = {
        verdict: at >= 0 && digestOk ? "pass" : "fail",
        evidence: {
          parts: bodies.length,
          page_digest_matched: digestOk,
          row_found: at >= 0,
          row_sent_sha: sha(text),
          row_returned_sha: at >= 0 ? sha(joined.slice(at, at + text.length)) : null,
          row_bytes: text.length,
        },
      }
    }

    // (6) fold_search, now fold_search, with scope behind_summary finds a row that only the summary stands for.
    const searchListed = stubRecords.some((r) => r.kind === "primary" && r.tools.split(",").includes("fold_search"))
    if (!folded || !searchListed || coveredMarkers.length === 0) {
      verdicts["6_search_behind_summary"] = notAvailable("fold_search is not in the tool list, or nothing is covered")
    } else {
      const marker = coveredMarkers[0]!
      const scoped = await callTool("fold_search", { query: marker, scope: "behind_summary" })
      const plain = await callTool("fold_search", { query: marker })
      // A marker from the live tail (not behind the summary) must not be found with the scope.
      // The live tail is what the latest conversation request still carries as it was sent.
      const latest = rows(readRequest(stubRecords.filter((r) => r.kind === "primary").at(-1)!.n))
      const tail = [...turnTexts].findLast(([key, text]) => key.startsWith("E2E-") && latest.includes(text))?.[0] ?? ""
      const tailScoped = tail === "" ? "" : await callTool("fold_search", { query: tail, scope: "behind_summary" })
      verdicts["6_search_behind_summary"] = {
        verdict: scoped.includes(marker) && (tail === "" || tailScoped.startsWith("no matches")) ? "pass" : "fail",
        evidence: {
          found_with_scope: scoped.includes(marker),
          found_without_scope: plain.includes(marker),
          scoped_bytes: scoped.length,
          live_tail_marker_found_with_scope: tail === "" ? null : !tailScoped.startsWith("no matches"),
        },
      }
    }

    // (7) Restart: the same session continues with the same fold.
    if (folded && committed) {
      const beforeRows = rows(readRequest(committed.n))
      const headBefore = sha(beforeRows.slice(beforeRows.indexOf(ENVELOPE_HEAD), beforeRows.indexOf(ENVELOPE_HEAD) + 200))
      await stop()
      await start()
      index++
      const after = await sendTurn(index, "after-restart")
      const raw = readRequest(after.n)
      const body = rows(raw)
      const headAfter = sha(body.slice(body.indexOf(ENVELOPE_HEAD), body.indexOf(ENVELOPE_HEAD) + 200))
      const sameSession = (await api("GET", `/api/session/${sessionID}`)).includes(sessionID)
      verdicts["7_restart_same_fold"] = {
        verdict: body.includes(ENVELOPE_HEAD) && headAfter === headBefore && sameSession && coveredMarkers.every((m) => !has(body, m)) ? "pass" : "fail",
        evidence: { envelope_head_same: headAfter === headBefore, session_found: sameSession, covered_rows_still_in_request: coveredMarkers.filter((m) => has(body, m)).length, reply_ms: after.reply - after.sentRequest },
      }
    } else {
      verdicts["7_restart_same_fold"] = { verdict: "fail", evidence: { reason: "no fold to carry over" } }
    }

    // (9) The fold notice appears once per committed fold.
    const events = readEvents()
    const notices = events.filter((e) => e.kind === "notice")
    const foldNotices = notices.filter((e) => e.detail?.kind === "fold")
    const handleSets = foldNotices.map((e) => JSON.stringify(e.detail?.handles ?? []))
    const repeated = handleSets.length - new Set(handleSets).size
    verdicts["9_fold_notice_once"] = {
      verdict: foldNotices.length > 0 && repeated === 0 ? "pass" : "fail",
      evidence: {
        fold_notices: foldNotices.length,
        repeated_notices: repeated,
        fold_start_notices: notices.filter((e) => e.detail?.kind === "fold_start").length,
      },
    }

    // (10) Conversation requests (primary and tool) and summaries share one tool list. A summary
    // without tools took the stateless fallback, which this run gives no reason for.
    // The host also sends a conversation-title request with no tools; it is not a conversation request.
    const titleRequest = (r: Record) => readRequest(r.n).includes("You name conversations")
    const stateless = stubRecords.filter((r) => r.kind === "fold" && r.tools === "")
    const judged = stubRecords.filter((r) => !titleRequest(r) && (r.kind !== "fold" || r.tools !== ""))
    const lists = new Map<string, number>()
    for (const r of judged) lists.set(r.tools, (lists.get(r.tools) ?? 0) + 1)
    verdicts["10_same_tool_list"] = {
      verdict: lists.size === 1 && stateless.length === 0 ? "pass" : "fail",
      evidence: {
        requests_judged: judged.length,
        distinct_tool_lists: lists.size,
        requests_by_kind: Object.fromEntries(
          ["primary", "fold", "tool"].map((kind) => [kind, stubRecords.filter((r) => r.kind === kind).length]),
        ),
        fold_requests_session_route_with_tools: judged.filter((r) => r.kind === "fold").length,
        stateless_fold_requests_without_tools: stateless.length,
        title_requests_without_tools: stubRecords.filter(titleRequest).length,
        tool_names: [...new Set([...lists.keys()].flatMap((k) => (k === "" ? [] : k.split(","))))],
      },
    }

    // (12) No request asks for more output than the model's catalogue entry allows, and the
    // conversation is not held under it when there is room. Every summary states the daemon's
    // allowance. OpenCode gives the hooks only the
    // model's reference, so this holds only when the plugin looks the limit up.
    {
      const asked = (kind: string) => stubRecords.filter((r) => r.kind === kind).map((r) => Number(JSON.parse(readRequest(r.n)).max_completion_tokens ?? 0)).filter((n) => n > 0)
      const primary = asked("primary")
      const summaries = asked("fold")
      const folds = stubRecords.filter((r) => r.kind === "fold").length
      verdicts["12_output_limit"] = {
        verdict: primary.length > 0 && [...primary, ...summaries].every((n) => n <= MODEL_OUTPUT) && Math.max(...primary) === MODEL_OUTPUT && folds > 0 && summaries.length === folds && summaries.every((n) => n === Math.min(12_000, MODEL_OUTPUT)) ? "pass" : "fail",
        evidence: { catalogue: MODEL_OUTPUT, primary_max: Math.max(...primary), primary_min: Math.min(...primary), summaries },
      }
    }

    // (11) The handoff: old view while holding, the session-route summary with the new view and the
    // prompt last, then the switch, with one handoff line.
    if (opts.handoff !== "on") verdicts["11_handoff"] = notAvailable("run without --handoff on")
    else if (!folded || !committed) verdicts["11_handoff"] = { verdict: "fail", evidence: { reason: "no commit to hand off" } }
    else {
      // `committed` is the switch: the first conversation request with the summary. The held
      // requests and the summary call that primed the new view come before it.
      const before = stubRecords.filter((r) => r.n > fold!.n && r.n < committed.n)
      const lastIsPrompt = (raw: string) => {
        const messages = JSON.parse(raw).messages ?? []
        return textOf(messages.at(-1)).includes(PROMPT_OPENING)
      }
      const oldView = before.filter((r) => r.kind === "primary" && !rows(readRequest(r.n)).includes(ENVELOPE_HEAD) && coveredMarkers.some((m) => has(rows(readRequest(r.n)), m)))
      const prime = before.find((r) => r.kind === "fold" && rows(readRequest(r.n)).includes(ENVELOPE_HEAD) && lastIsPrompt(readRequest(r.n)))
      const switched = coveredMarkers.some((m) => has(rows(readRequest(committed.n)), m)) ? undefined : committed
      const handoffs = events.filter((e) => e.kind === "handoff")
      const fallbacks = (await Bun.file(logPath).text()).split("\n").filter((l) => l.includes("the session route failed")).length
      verdicts["11_handoff"] = {
        verdict: handoffs.length > 0 && handoffs[0].detail?.primed === true && oldView.length > 0 && prime !== undefined && switched !== undefined && fallbacks === 0 ? "pass" : "fail",
        evidence: {
          handoff_lines: handoffs.length,
          handoff_reasons: handoffs.map((e) => e.detail?.reason),
          primed: handoffs.map((e) => e.detail?.primed),
          held_requests: handoffs.map((e) => e.detail?.held),
          old_view_requests_while_holding: oldView.length,
          prime_request_n: prime?.n ?? null,
          prime_carries_new_view_prompt_last: prime !== undefined,
          switch_request_n: switched?.n ?? null,
          session_route_fallbacks: fallbacks,
        },
      }
    }
  } catch (error) {
    verdicts["run_error"] = { verdict: "fail", evidence: { message: error instanceof Error ? error.message : String(error) } }
  } finally {
    await stop()
    stub.stop(true)
  }

  // (8) The server log: no unhandled rejection, uncaught exception or error line.
  const logFiles = [logPath, ...listLogs(join(dirs.data, "opencode", "log"))]
  const lines = logFiles.flatMap((file) => readFileSync(file, "utf8").split("\n"))
  const counts = {
    unhandled_rejection: lines.filter((l) => /unhandled rejection/i.test(l)).length,
    uncaught_exception: lines.filter((l) => /uncaught exception/i.test(l)).length,
    error_lines: lines.filter((l) => /\bERROR\b/.test(l)).length,
    lines: lines.length,
  }
  verdicts["8_no_unhandled_error_in_log"] = {
    verdict: counts.unhandled_rejection === 0 && counts.uncaught_exception === 0 && counts.error_lines === 0 ? "pass" : "fail",
    evidence: counts,
  }

  const report = {
    run_tag: runTag,
    stub_requests: stubRecords.length,
    fold_requests: foldWindows.length,
    verdicts,
  }
  console.log(JSON.stringify(report, null, 2))
  const failed = Object.values(verdicts).filter((v) => v.verdict === "fail")
  if (failed.length > 0) exitCode = 1
  if (opts.keep) console.error(`kept ${root}`)
  else rmSync(root, { recursive: true, force: true })
  process.exitCode = exitCode
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 2
})
