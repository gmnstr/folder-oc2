/**
 * WP12 (shim half): the plugin's own event log.
 *
 * One append-only JSONL file per state dir, written by this shim and nothing
 * else. These checks drive the real hook, so what they read is what a session
 * writes — not a stub of the writer. Each case also carries the mutation it
 * catches; see the report for the three that were run by hand.
 *
 *   bun checks/plugin-events.ts
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (x: unknown) => x } },
    }))
  },
})

const { handleContext, EventLog, statusOf } = await import("../plugin/index.ts")
const { EventLog: EventLogOnly } = await import("../plugin/events.ts")
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`
const root = mkdtempSync(join(tmpdir(), "acp-events-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

type Line = { seq: number; ts: string; kind: string; session: string; detail: Record<string, unknown> }

function lines(path: string): Line[] {
  if (!existsSync(path)) return []
  const text = readFileSync(path, "utf8")
  return text
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Line)
}

function raw(path: string): string {
  return existsSync(path) ? readFileSync(path, "utf8") : ""
}

const settings = await readSettings(SHIPPED)
const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }

/** A deps bundle whose daemon answers `within` with no moves and no projection. */
function harness(stateDir: string, options: { tokens?: number } = {}) {
  const events = EventLog.open(stateDir)
  const deps = {
    backend: {
      call: async () => ({
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: options.tokens ?? 10,
        target_tokens: 100_000,
        est_tokens: options.tokens ?? 10,
        moves: [],
        projection: [],
        terminal: { kind: "within" },
      }),
    },
    ctx: {
      session: { context: async () => [{ id: "m1", type: "user" }] },
      generate: { text: async () => "unused" },
    },
    options: {},
    windows: new Map([["anthropic/claude-opus-4-6", 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
  }
  return { deps, events }
}

function event(messages: unknown, sessionID = "ses_events") {
  return { sessionID, model, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}

const text = (body: string) => [{ id: "m1", role: "user", content: [{ type: "text", text: body }] }]

// ---------------------------------------------------------------------------
// 1 + 2 + 3: an admitted turn writes one admission line and one calibration
// line, with the fields the report promises and no transcript text.
{
  const dir = join(root, "admitted")
  const { deps, events } = harness(dir)
  const messages = text("EVENTS-SENTINEL-admitted-should-never-be-written")
  const ev = event(messages)
  await handleContext(deps as any, ev as any)

  const written = lines(events.status().path)
  const admission = written.filter((line) => line.kind === "admission")
  const calibration = written.filter((line) => line.kind === "calibration")

  check("an admitted turn writes exactly one admission line", admission.length === 1, `${admission.length}`)
  check("it records the tier, estimate, bound, budget and model", (() => {
    const d = admission[0]?.detail ?? {}
    return (
      typeof d.tier === "string" &&
      typeof d.est === "number" &&
      typeof d.upper === "number" &&
      d.upper >= (d.est as number) &&
      typeof d.budget === "number" &&
      d.budget === 165_952 &&
      d.model === "anthropic/claude-opus-4-6" &&
      d.session === undefined &&
      admission[0].session === "ses_events"
    )
  })(), JSON.stringify(admission[0]?.detail))
  check("it records the reduction the projection made", admission[0]?.detail.removed === 0)
  check("a calibration line records ratio, prior and the new bound", (() => {
    const d = calibration[0]?.detail ?? {}
    return (
      calibration.length === 1 &&
      d.ratio === 0.328125 &&
      d.prior === 0.3125 &&
      typeof d.bound_tokens === "number" &&
      d.untrusted === false
    )
  })(), JSON.stringify(calibration[0]?.detail))
  check("every line is JSON with an increasing seq and an ISO timestamp", (() => {
    return written.every(
      (line, i) =>
        line.seq === i + 1 &&
        typeof line.ts === "string" &&
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(line.ts),
    )
  })())
}

// ---------------------------------------------------------------------------
// 4: a refusal writes its code and rule, and still throws to the caller.
{
  const dir = join(root, "refused")
  const { deps, events } = harness(dir)
  const bad = [{ role: "tool", content: [{ type: "tool-result", id: "call_1", result: { output: "ok" } }] }]
  let thrown: any = null
  try {
    await handleContext(deps as any, event(bad, "ses_refused") as any)
  } catch (error) {
    thrown = error
  }
  const written = lines(events.status().path)
  const refusal = written.filter((line) => line.kind === "refusal")
  check("a refused turn throws the refusal to the caller", thrown?.code === "host_invalid", String(thrown?.code))
  check("a refused turn writes one refusal line with its code", refusal.length === 1 && refusal[0].detail.code === "host_invalid", JSON.stringify(refusal[0]?.detail))
  check("the refusal line names the rule that was broken", Array.isArray(refusal[0]?.detail.rules) && (refusal[0].detail.rules as string[]).includes("result_without_call"), JSON.stringify(refusal[0]?.detail.rules))
  check("a refusal for an invalid host array records no admission", written.every((line) => line.kind !== "admission"))
}

// ---------------------------------------------------------------------------
// 5: seq continues across a restart of the writer object.
{
  const dir = join(root, "restart")
  mkdirSync(dir, { recursive: true })
  const first = EventLogOnly.open(dir)
  first.append("admission", "ses_restart", { est: 1 })
  first.append("admission", "ses_restart", { est: 2 })
  const second = EventLogOnly.open(dir)
  second.append("admission", "ses_restart", { est: 3 })
  const written = lines(second.status().path)
  check("seq continues across a restart of the writer", written.map((line) => line.seq).join(",") === "1,2,3", written.map((line) => line.seq).join(","))
  check("the reopened writer reports the last seq it wrote", second.status().seq === 3, String(second.status().seq))
}

// ---------------------------------------------------------------------------
// 6: a final line cut mid-write is dropped, and writing continues after it.
{
  const dir = join(root, "truncated")
  const path = join(dir, "plugin-events.jsonl")
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    path,
    '{"seq":1,"ts":"2026-01-01T00:00:00.000Z","kind":"admission","session":"s","detail":{}}\n' +
      '{"seq":2,"ts":"2026-01-01T00:00:01.000Z","kind":"admission","session":"s","detail":{}}\n' +
      '{"seq":3,"ts":"2026-01-01T00:00:02.000Z","kind":"admi',
  )
  const log = EventLogOnly.open(dir)
  log.append("refusal", "s", { code: "over_budget" })
  const written = lines(log.status().path)
  check("a truncated final line is removed on open, not read as an event", written.length === 3 && written[2].seq === 3, `${written.length}:${written.map((l) => l.seq).join(",")}`)
  check("the writer continues after the repaired file", written[2].kind === "refusal" && written[2].detail.code === "over_budget")
}

// ---------------------------------------------------------------------------
// 6b: the tail window is a bound on cost, not a bound on what may be recovered.
// `structural` caps strings and collections separately, so one legal event can be
// larger than the window; a reader that starts inside it can neither see its seq
// nor find the boundary a repair may cut at.
{
  const dir = join(root, "oversized")
  mkdirSync(dir, { recursive: true })
  const path = join(dir, "plugin-events.jsonl")
  const event = (seq: number, pad: number) =>
    `${JSON.stringify({ seq, ts: "2026-01-01T00:00:00.000Z", kind: "refusal", session: "s", detail: { code: "over_budget", pad: "x".repeat(pad) } })}\n`
  writeFileSync(path, event(1, 0) + event(2, 0) + event(3, 200 * 1024))
  const log = EventLogOnly.open(dir)
  check("an event larger than the tail window is still read for its seq", log.status().seq === 3, String(log.status().seq))
  log.append("refusal", "s", { code: "over_budget" })
  const continued = lines(log.status().path)
  check("after an oversized event the seq continues instead of restarting", continued.map((l) => l.seq).join(",") === "1,2,3,4", continued.map((l) => l.seq).join(","))
}

// ---------------------------------------------------------------------------
// 6c: a fragment larger than the window is still cut at a line boundary. The old
// window cut `size - window` bytes and so removed content in front of the
// fragment as well.
{
  const dir = join(root, "oversized-fragment")
  mkdirSync(dir, { recursive: true })
  const path = join(dir, "plugin-events.jsonl")
  const whole = (seq: number) => `${JSON.stringify({ seq, ts: "2026-01-01T00:00:00.000Z", kind: "admission", session: "s", detail: {} })}\n`
  writeFileSync(path, whole(1) + whole(2) + `{"seq":3,"ts":"2026-01-01T00:00:00.000Z","kind":"admission","detail":{"pad":"${"x".repeat(200 * 1024)}`)
  const before = readFileSync(path, "utf8").length
  const log = EventLogOnly.open(dir)
  const after = readFileSync(path, "utf8")
  check("a cut final line larger than the window is removed whole", after === whole(1) + whole(2), `${before} -> ${after.length} bytes`)
  check("the seq before an oversized fragment is recovered", log.status().seq === 2, String(log.status().seq))
}


// part, in a tool result, and in a summary-shaped string; the log is then read
// whole. The assertion that the file has lines is what makes this fail when the
// feature is removed — an empty file would otherwise pass.
{
  const dir = join(root, "sentinel")
  const { deps, events } = harness(dir)
  const sentinel = "EVENTS-SENTINEL-8d1f-must-not-appear"
  const messages = [
    { id: "m1", role: "user", content: [{ type: "text", text: `hello ${sentinel}` }] },
    {
      id: "m2",
      role: "assistant",
      content: [
        { type: "tool-call", id: "call_a", name: "read", input: { path: sentinel } },
        { type: "tool-result", id: "call_a", result: { output: sentinel } },
      ],
    },
  ]
  await handleContext(deps as any, event(messages, "ses_sentinel") as any)
  const body = raw(events.status().path)
  check("the sentinel turn wrote events", body.length > 0 && lines(events.status().path).length >= 1, `${lines(events.status().path).length}`)
  check("no message text, tool input or tool output reaches the log", !body.includes(sentinel), `file ${body.length} bytes`)
  check("no detail value is longer than the structural cap", lines(events.status().path).every((line) => JSON.stringify(line.detail).length < 2_000))
}

// ---------------------------------------------------------------------------
// 8: a state dir that cannot be written degrades to a failure count and leaves
// the admission decision exactly as it was.
{
  const dir = join(root, "readonly")
  mkdirSync(dir, { recursive: true })
  mkdirSync(join(dir, "plugin-events.jsonl"), { recursive: true })
  chmodSync(join(dir, "plugin-events.jsonl"), 0o500)
  const { deps, events } = harness(dir)
  const messages = text("read only state dir")
  const ev = event(messages, "ses_readonly")
  let threw: unknown = null
  try {
    await handleContext(deps as any, ev as any)
  } catch (error) {
    threw = error
  }
  const status = events.status()
  check("an unwritable log does not end the turn", threw === null, String(threw))
  check("an unwritable log leaves the admission in place", JSON.stringify(ev.messages) === JSON.stringify(messages), JSON.stringify(ev.messages))
  check("an unwritable log leaves the output floor raised", ev.options.maxTokens === 32_000, JSON.stringify(ev.options))
  check("an unwritable log reports its failures instead of throwing", status.failed > 0, `failed=${status.failed}`)
  check("the failure count is reported beside the path and seq", status.path.endsWith("plugin-events.jsonl") && status.seq === 0, JSON.stringify(status))
  chmodSync(join(dir, "plugin-events.jsonl"), 0o700)
}

// ---------------------------------------------------------------------------
// 9: the status surface carries the event block next to the shim's own fields.
{
  const dir = join(root, "status")
  const { deps, events } = harness(dir)
  await handleContext(deps as any, event(text("status surface"), "ses_status") as any)
  const status = statusOf(deps as any) as any
  check("status reports the event log beside its own fields", (() => {
    return (
      status.enabled === true &&
      status.settings === 3 &&
      Array.isArray(status.windows) &&
      status.windows[0]?.model === "anthropic/claude-opus-4-6" &&
      typeof status.events?.path === "string" &&
      status.events.path === events.status().path &&
      status.events.seq === events.status().seq &&
      status.events.failed === events.status().failed &&
      status.events.seq >= 2
    )
  })(), JSON.stringify(status))
}

// ---------------------------------------------------------------------------
// 10: a long session id stays correlatable. `structuralString` replaces prose over
// 120 characters with `<N chars>`, which for the `session` field would erase the one
// value that ties a line to a turn — every long-id session would look alike.
{
  const dir = join(root, "session-label")
  const log = EventLogOnly.open(dir)
  const base = `ses_${"x".repeat(196)}`
  const other = `${base.slice(0, 150)}${"y".repeat(base.length - 150)}`
  log.append("admission", base, {})
  log.append("admission", other, {})
  log.append("admission", base, {})
  log.append("admission", "ses_short", {})
  const written = lines(log.status().path)
  const label = written[0]?.session ?? ""
  check("a long session id keeps a stable prefix", base.length === 200 && label.startsWith(base.slice(0, 64)), label)
  check("a long session id is not erased from the event", label.length > 0 && !/<200 chars>/.test(label), label)
  check("the same session id gets the same label twice", written[2]?.session === label, `${written[2]?.session}`)
  check("ids that differ past the cut stay distinguishable", written[1]?.session !== label, `${written[1]?.session}`)
  check("the label is bounded", label.length <= 92, `${label.length} chars: ${label}`)
  check("a short session id is written whole", written[3]?.session === "ses_short", `${written[3]?.session}`)
}

rmSync(root, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
