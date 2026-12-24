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
const ENVELOPE_HEAD = "Condensed record of earlier conversation"

type Opts = {
  opencode: string
  daemon: string
  model: string
  turns: number
  foldDelayMs: number
  turnChars: number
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
    turns: num("turns", 20),
    foldDelayMs: num("fold-delay-ms", 8000),
    turnChars: num("turn-chars", 1500),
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
  tools: string[]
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

  // The shipped policy, with the fold trigger lowered so a short session crosses it.
  const policy = JSON.parse(readFileSync(join(CHECKOUT, "project/settings-v3.json"), "utf8"))
  policy.max_context_pressure = 0.15
  policy.protected_recent_tokens = 600
  policy.protected_min_rows = 2
  policy.models = {
    "stub/m": { kind: "unbounded", framing_bytes: 0, derivation: "e2e stub: no count endpoint" },
  }
  const settingsFile = join(root, "settings.json")
  writeFileSync(settingsFile, JSON.stringify(policy, null, 2))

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
      const tools: string[] = (body.tools ?? []).map((tool: any) => tool?.function?.name ?? tool?.name ?? "")
      const isFold = raw.includes(FOLD_MARK) || raw.includes(MERGE_MARK)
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
      sse += `data: ${JSON.stringify({ ...base, choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`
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
          settingsFile,
          contextLimit: 24000,
          nativeCompaction: "off",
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
            limit: { context: 200000, output: 8000 },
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
    const fold = foldWindows.at(-1)
    // The commit reaches the provider on the next request, so one more turn carries it.
    if (fold && fold.t1 !== null) {
      index++
      await sendTurn(index, "post-commit")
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
              "the turn sent while the summary was in flight was sent only after the summary finished: detached folding is not on this base",
              { wait_ms_after_summary_end: sentDuring[0]!.t0 - fold!.t1! },
            )
    }

    // (3) Turns sent while the summary ran must stay verbatim in later requests.
    const later = stubRecords.filter((r) => r.kind === "primary" && committed && r.n > committed.n)
    const windowMarkers = primaryWindow.filter((item) => item.marker.includes("during-fold") && folded && item.t0 >= fold!.t0 && item.t0 < fold!.t1!).map((item) => item.marker)
    if (!folded) verdicts["3_turns_during_summary_verbatim"] = { verdict: "fail", evidence: {} }
    else if (windowMarkers.length === 0) {
      verdicts["3_turns_during_summary_verbatim"] = notAvailable("no turn was sent during the summary, see verdict 2")
    } else {
      const verbatim = windowMarkers.filter((marker) =>
        later.every((r) => rows(readRequest(r.n)).includes(turnTexts.get(marker)!)),
      )
      verdicts["3_turns_during_summary_verbatim"] = {
        verdict: verbatim.length === windowMarkers.length && later.length > 0 ? "pass" : "fail",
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

    // (6) Schema check first: the search scope exists only where the base has it.
    const schemaRequest = stubRecords.find((r) => r.kind === "primary" && r.tools.includes("fold_search"))
    const searchSchema = schemaRequest ? readRequest(schemaRequest.n).includes("behind_summary") : false

    // (5) fold_expand returns the original bytes of a covered row.
    let expandVerdict: { verdict: string; evidence: Record<string, unknown> } = { verdict: "fail", evidence: {} }
    if (folded && handle && coveredMarkers.length > 0) {
      const marker = coveredMarkers[0]!
      const text = turnTexts.get(marker)!
      const before = stubRecords.length
      await sendText(`call-fold_expand-${runTag}`, `CALL_TOOL fold_expand {"handle":"${handle}","depth":"full"}`)
      await waitFor(() => stubRecords.slice(before).some((r) => r.kind === "tool"), "the fold_expand result")
      const toolRecord = stubRecords.slice(before).find((r) => r.kind === "tool")!
      const toolBody = JSON.parse(readRequest(toolRecord.n))
      const result = (toolBody.messages ?? [])
        .filter((m: any) => m.role === "tool")
        .map((m: any) => textOf(m))
        .join("\n")
      const at = result.indexOf(text)
      const returned = at >= 0 ? result.slice(at, at + text.length) : ""
      expandVerdict = {
        verdict: at >= 0 && sha(returned) === sha(text) ? "pass" : "fail",
        evidence: {
          row_marker_present: result.includes(marker),
          row_sent_sha: sha(text),
          row_returned_sha: sha(returned),
          row_bytes: text.length,
          result_bytes: result.length,
        },
      }
    }
    verdicts["5_fold_expand_original_bytes"] = expandVerdict

    // (6) fold_search with scope behind_summary.
    if (!searchSchema) verdicts["6_search_behind_summary"] = notAvailable("fold_search has no behind_summary scope on this base")
    else verdicts["6_search_behind_summary"] = { verdict: "fail", evidence: { note: "scope present but not exercised by this version" } }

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
