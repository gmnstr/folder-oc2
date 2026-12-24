// What a fold costs, from the log alone: the shim's own time on the turn, and each
// daemon round trip.
//
// Run: bun checks/fold-timing.ts
//
// Folds run inline on the request the model is waiting for, so "folding is slow"
// has three possible owners — the shim, the daemon, the provider — and before this
// file the log told them apart nowhere: the only durations were the summary model's
// answer and the committed total, both inside `foldOnce`.
//
// Two lines carry the split: `context hook: <n> ms` from entry to exit of
// `handleContext`, and `backend <verb>: <n> ms` for each round trip. Both carry a
// duration and a protocol word only. The turn's rows, the fold prompt, the summary
// and the reply body never reach a log line: the last cases feed each of them a
// marker and fail if any marker is printed.
//
// The daemon here is a spawned stub speaking protocol v2 through the real
// `Backend`, so the round-trip line is produced by the code under test rather
// than by a helper that shares its name. Stub provider and stub daemon only.

import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const DIR = mkdtempSync(join(tmpdir(), "acp-fold-timing-"))
const STUB = `${DIR}/stub.ts`

// The stub daemon. One fold offered on the first sync, `within` after it, so the
// turn exercises the sync → generate → commit path and nothing else.
const stubSource = `#!/usr/bin/env bun
const decoder = new TextDecoder()
let buffer = ""
let syncs = 0
const send = (reply: unknown) => process.stdout.write(JSON.stringify(reply) + "\\n")
const reader = Bun.stdin.stream().getReader()
for (;;) {
  const { done, value } = await reader.read()
  if (done) break
  buffer += decoder.decode(value, { stream: true })
  for (let nl = buffer.indexOf("\\n"); nl >= 0; nl = buffer.indexOf("\\n")) {
    const line = buffer.slice(0, nl)
    buffer = buffer.slice(nl + 1)
    if (!line.trim()) continue
    const request = JSON.parse(line)
    if (request.verb === "commit") {
      send({
        version: 2,
        ok: true,
        verb: "commit",
        applied: true,
        projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }],
      })
    } else if (request.verb === "abandon") {
      send({ version: 2, ok: true, verb: "abandon", dropped: true })
    } else {
      syncs += 1
      const offered = syncs === 1
      send({
        version: 2,
        ok: true,
        verb: "sync",
        state: offered ? "over" : "within",
        tokens: offered ? 26224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offered ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offered
          ? {
              fold: {
                token: "f1",
                sources: ["u1", "u2"],
                span: ["u1", "u2"],
                prompt: "Condense the two rows. SECRET-PROMPT-TEXT",
                summary_target_tokens: 400,
                bound_tokens: 500,
              },
            }
          : {}),
        terminal: { kind: "within" },
      })
    }
  }
}
`

writeFileSync(STUB, stubSource)
chmodSync(STUB, 0o755)

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const module = (await import("../plugin/index.ts")) as any
const { Backend, handleContext } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }

const ROW_MARKER = "SECRET-ROW-TEXT"
const PROMPT_MARKER = "SECRET-PROMPT-TEXT"
const SUMMARY_MARKER = "SECRET-SUMMARY-TEXT"

const body = "lorem ipsum dolor sit amet ".repeat(1_850)
function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
const rows = () => [
  user("u1", `${ROW_MARKER} ${body}`),
  user("u2", body),
  user("u3", "the row the fold leaves behind"),
]

/** Collects everything the shim writes to either console channel. */
function capture() {
  const lines: string[] = []
  const oldInfo = console.info
  const oldError = console.error
  console.info = (message?: unknown) => {
    lines.push(String(message))
  }
  console.error = (message?: unknown) => {
    lines.push(String(message))
  }
  return {
    lines,
    restore() {
      console.info = oldInfo
      console.error = oldError
    },
  }
}

const stateDir = join(DIR, "state")
mkdirSync(stateDir, { recursive: true })
const backend = new Backend(STUB, stateDir, SHIPPED)

const generate = async () => ({ text: `${SUMMARY_MARKER} the condensed rows` })
const deps = {
  backend,
  ctx: {
    session: { context: async () => [] },
    generate: { text: generate },
    experimental: { generate: { text: generate } },
  },
  options: {},
  windows: new Map([[KEY, 200_000]]),
  settings,
  requests: new Map(),
  calibration: new Map(),
  enabled: true,
}

const eyes = capture()
try {
  await handleContext(deps, {
    sessionID: "ses_timing",
    model: MODEL,
    messages: rows(),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  })
} finally {
  eyes.restore()
  await backend.stop()
}

// ---------------------------------------------------------------------------
// 1: the turn is timed end to end, and every daemon call is timed on its own.
// ---------------------------------------------------------------------------
{
  const hook = eyes.lines.filter((line) => /^\[folder-oc2\] context hook: \d+ ms$/.test(line))
  check("the turn is timed from entry to exit", hook.length === 1, hook.join(" | ") || "(no line)")

  const sync = eyes.lines.filter((line) => /^\[folder-oc2\] backend sync: \d+ ms$/.test(line))
  const commit = eyes.lines.filter((line) => /^\[folder-oc2\] backend commit: \d+ ms$/.test(line))
  check("the daemon round trip is timed on the sync", sync.length >= 1, `${sync.length} line(s)`)
  check("the daemon round trip is timed on the commit", commit.length === 1, commit.join(" | ") || "(no line)")

  // The turn encloses its daemon calls, so no round trip can outlast it: a line
  // dated past the turn's own duration would be measuring something else.
  const turnMs = Number((hook[0] ?? "").replace(/\D+$/, "").replace(/^\[folder-oc2\] context hook: /, ""))
  const verbMs = [...sync, ...commit].map((line) => Number(line.replace(/^\[folder-oc2\] backend [a-z_]+: /, "").replace(/ ms$/, "")))
  check(
    "each round trip fits inside the turn that made it",
    hook.length === 1 && verbMs.length > 0 && verbMs.every((ms) => ms <= turnMs),
    `turn ${turnMs} ms, calls ${verbMs.join("/")} ms`,
  )
  check(
    "every daemon line is a verb and a duration, nothing else",
    eyes.lines
      .filter((line) => line.includes("] backend "))
      .every((line) => /^\[folder-oc2\] backend [a-z_]+: \d+ ms$/.test(line)),
    eyes.lines.filter((line) => line.includes("] backend ")).join(" | ").slice(0, 240),
  )
}

// ---------------------------------------------------------------------------
// 2: the log is a timing record, not a copy of the turn.
// ---------------------------------------------------------------------------
{
  check(
    "no line carries the turn's rows, the fold prompt or the summary",
    eyes.lines.length > 0 &&
      eyes.lines.every(
        (line) => !line.includes(ROW_MARKER) && !line.includes(PROMPT_MARKER) && !line.includes(SUMMARY_MARKER),
      ),
    `${eyes.lines.length} line(s)`,
  )
  check(
    "and no line echoes the daemon's reply body",
    eyes.lines.every((line) => !line.includes("the condensed rows")),
    `${eyes.lines.length} line(s)`,
  )
}

// The stub wrote nothing of its own into the shim's log, and the turn folded:
// a timing check on a turn that did nothing would pass vacuously.
check(
  "the turn the timing describes is a fold that committed",
  eyes.lines.some((line) => line.includes("committed in")),
  `${eyes.lines.length} line(s)`,
)

rmSync(DIR, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
