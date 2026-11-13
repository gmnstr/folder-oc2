// What a fold's record says about the answer's size, and what it must not do:
// shorten it.
//
// The live pilot found the observed half of this defect: nine folds, a 60,038 ms
// median, and seven answers over the 4,000 tokens the daemon asked for, the largest
// 78,173 chars. The other half is a limit of the runtime, established from the
// 2.2.5 bundle rather than guessed:
//
//   `p("Generate.text")` builds `z_.request({model, prompt, http})` — no
//   `generation.maxTokens` — and reduces the result to `.text`. The plugin-facing
//   call in `plugin/index.ts` therefore has no output cap to set, no finish reason
//   that would say a provider ceiling ended the answer, and no usage to read.
//   A `session.hook("generate", …)` can set `options.maxTokens`, but
//   `SessionModelRequest.prepare` runs it only for session-scoped requests, and the
//   stateless generate runs no hook at all.
//
// So the shim cannot cap the answer and cannot tell a complete answer from a cut
// one. What it can do is count the answer in the daemon's own basis — code points
// over four, rounded up, exactly `budget::estimate_tokens` — and say whether it
// fitted the ask and the bound. This file pins that count, the three verdicts, and
// the rule that makes the count honest: the text that is committed is the text the
// model wrote, never a shortened one that would fake a fit.

import { mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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
const { handleContext, EventLog } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v2.json")
const root = mkdtempSync(join(tmpdir(), "acp-fold-size-"))
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

const body = "lorem ipsum dolor sit amet ".repeat(1_850)
function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
const rows = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** The daemon's basis, spelled out here so an estimator that drifts fails loudly. */
const daemonTokens = (text: string) => Math.ceil(Array.from(text).length / 4)

/** A daemon that offers one fold with the bounds given, then goes quiet. */
function foldingDaemon(asked: number, allowed: number) {
  const syncs: any[] = []
  const commits: any[] = []
  return {
    syncs,
    commits,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        return { ...FOLD_OK, projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }] }
      }
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      syncs.push(JSON.parse(JSON.stringify(request)))
      const first = syncs.length === 1
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: first ? "over" : "within",
        tokens: first ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: first ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(first
          ? {
              fold: {
                token: "f1",
                sources: ["u1", "u2"],
                span: ["u1", "u2"],
                prompt: "Condense the two rows.",
                summary_target_tokens: asked,
                bound_tokens: allowed,
              },
            }
          : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

/** Records the whole argument the summariser was called with, and answers `answer`. */
function recorder(answer: string) {
  const calls: any[] = []
  const text = async (args: any) => {
    calls.push(args)
    return { text: answer }
  }
  return { calls, text }
}

/** Runs one fold and returns what the shim logged and committed. */
async function foldOnceWith(answer: string, asked: number, allowed: number) {
  const notes: string[] = []
  const oldInfo = console.info
  console.info = (message?: unknown) => {
    notes.push(String(message))
  }
  const generated = recorder(answer)
  const backend = foldingDaemon(asked, allowed)
  const stateDir = join(root, `fold-${asked}-${allowed}-${notes.length}-${Date.now()}`)
  mkdirSync(stateDir, { recursive: true })
  const deps = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: generated.text },
      experimental: { generate: { text: generated.text } },
    },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
  }
  try {
    await handleContext(deps, {
      sessionID: "ses_size",
      model: MODEL,
      messages: rows(),
      options: { maxTokens: 1_024 },
      system: null,
      tools: null,
    })
  } finally {
    // An assertion failure must not leave a later case's lines uncaptured.
    console.info = oldInfo
  }
  const lines = notes.filter((line) => line.includes("the summary model answered in"))
  return { notes, lines, calls: generated.calls, commits: backend.commits }
}

// ---------------------------------------------------------------------------
// 1: the call the shim makes carries no cap — because the runtime ignores one.
// ---------------------------------------------------------------------------
{
  const { calls, lines } = await foldOnceWith("a short summary", 400, 500)
  const args: any = calls[0] ?? {}
  check("the summariser was asked exactly once", calls.length === 1, `${calls.length}`)
  const keys = Object.keys(args).sort().join(",")
  check(
    "the generate call carries the prompt and the model and nothing else",
    keys === "model,prompt",
    keys,
  )
  check(
    "the model is the one the turn named",
    args.model?.providerID === "deepseek" && args.model?.id === "deepseek-flash",
    JSON.stringify(args.model),
  )
  check("the record of the answer was written", lines.length === 1, `${lines.length}`)
  check(
    "an answer inside the ask is counted and reported as fitting",
    typeof lines[0] === "string" &&
      lines[0].includes("with 15 chars (4 tokens)") &&
      lines[0].includes("asked for at most 400 tokens of 500 allowed") &&
      !lines[0].includes("over the"),
    lines[0] ?? "(no line)",
  )
}

// ---------------------------------------------------------------------------
// 2: over the ask, inside the bound — the overshoot the pilot measured.
// ---------------------------------------------------------------------------
{
  const answer = "o".repeat(1_700) // 425 tokens: over 400, inside 500
  const { lines, commits } = await foldOnceWith(answer, 400, 500)
  check(
    "an answer over the ask and inside the bound says so, and which side of both",
    typeof lines[0] === "string" &&
      lines[0].includes("(425 tokens)") &&
      lines[0].includes(", over the 400-token ask inside the 500-token bound"),
    lines[0] ?? "(no line)",
  )
  check(
    "and that answer is committed, because the headroom is the point of asking for less",
    commits.length === 1 && commits[0].summary === answer,
    `${commits.length} commit(s)`,
  )
}

// ---------------------------------------------------------------------------
// 3: over the bound — the answer the daemon refuses, at the pilot's own shape.
// ---------------------------------------------------------------------------
{
  const answer = "o".repeat(19_544 * 4) // ≈ 19,544 tokens: the pilot's largest answer
  const { lines } = await foldOnceWith(answer, 4_000, 11_562)
  check(
    "an answer over the bound is reported as one the daemon refuses",
    typeof lines[0] === "string" &&
      lines[0].includes("(19544 tokens)") &&
      lines[0].includes(", over the 11562-token bound the daemon refuses"),
    lines[0] ?? "(no line)",
  )
}

// ---------------------------------------------------------------------------
// 4: the count is code points, not UTF-16 units — the daemon's arithmetic.
// ---------------------------------------------------------------------------
{
  const answer = "𝄞".repeat(1_000) // 1,000 code points, 2,000 UTF-16 units
  const { lines, commits } = await foldOnceWith(answer, 400, 500)
  check(
    "an answer of astral code points is counted as code points over four",
    typeof lines[0] === "string" && lines[0].includes("with 1000 chars (250 tokens)") && !lines[0].includes("over the"),
    lines[0] ?? "(no line)",
  )
  check(
    "a count taken from string length would have called this answer over the ask",
    Math.ceil(answer.length / 4) === 500 && daemonTokens(answer) === 250,
    `${daemonTokens(answer)} vs ${Math.ceil(answer.length / 4)}`,
  )
  check("and the text it commits is that same text, unchanged", commits[0]?.summary === answer)
}

// ---------------------------------------------------------------------------
// 5: the record never carries the summary itself (REVIEW-2026-11-13 F2).
// ---------------------------------------------------------------------------
{
  const answer = "SECRET-SUMMARY-TEXT " + "o".repeat(1_000)
  const { notes } = await foldOnceWith(answer, 400, 500)
  check(
    "no line the fold writes contains the summary's text",
    notes.length > 0 && notes.every((line) => !line.includes("SECRET-SUMMARY-TEXT")),
    `${notes.length} line(s)`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
