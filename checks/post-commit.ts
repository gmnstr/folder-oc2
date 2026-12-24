// #51: a commit that failed after the daemon made it durable is unresolved, not refused.
//
//   bun checks/post-commit.ts      (stub backend only; no daemon needed)
//
// The daemon answers a failure that comes after the commit is durable with error
// code `post_commit`. The fold landed, so the shim must treat it the way it treats
// `commit_unresolved`: the outcome is unresolved, the turn stops with that refusal,
// nothing is abandoned, and the next sync reconciles the outstanding token. Before
// the fix, `post_commit` fell through to "the daemon refused the commit": the paid
// fold was abandoned and its proposal taken back although its commit had landed.
//
// Control: a real refusal (`bad_request`) is still a refusal.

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
const { handleContext, Refusal, DaemonError } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-post-commit-"))
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const rows = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** One fold offered on the first sync; the commit answers with `commitError`. */
function daemon(commitError: Error) {
  const abandons: string[] = []
  let commits = 0
  let syncs = 0
  const fold = {
    token: "f1",
    sources: ["u1", "u2"],
    span: ["u1", "u2"],
    prompt: "Condense the two rows.",
    summary_target_tokens: 400,
    bound_tokens: 500,
  }
  return {
    abandons,
    get commits() {
      return commits
    },
    syncs: () => syncs,
    async call(request: any) {
      if (request.verb === "commit") {
        commits++
        throw commitError
      }
      if (request.verb === "abandon") {
        abandons.push(String(request.fold))
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      syncs++
      const offered = syncs === 1
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offered ? "over" : "within",
        tokens: offered ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offered ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offered ? { fold } : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

async function run(commitError: Error, tag: string) {
  const backend = daemon(commitError)
  const stateDir = join(root, tag)
  mkdirSync(stateDir, { recursive: true })
  const unresolved = new Map()
  const summariser = { text: async () => ({ text: "a short summary" }) }
  const deps = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: summariser,
      experimental: { generate: summariser },
    },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    unresolved,
    enabled: true,
  }
  const logged: string[] = []
  const oldError = console.error
  const oldInfo = console.info
  console.error = (message?: unknown) => logged.push(String(message))
  console.info = (message?: unknown) => logged.push(String(message))
  let thrown: any = null
  try {
    await handleContext(deps, { sessionID: `ses_${tag}`, model: MODEL, messages: rows(), options: { maxTokens: 1_024 }, system: null, tools: null })
  } catch (error) {
    thrown = error
  } finally {
    console.error = oldError
    console.info = oldInfo
  }
  return { backend, unresolved, thrown, logged, sessionID: `ses_${tag}` }
}

// 1. The daemon reports a failure after the commit became durable.
{
  const outcome = await run(new DaemonError("post_commit", "the commit is durable; the reply could not be sent"), "post")
  check(
    "post_commit ends the turn as an unresolved commit, not a refusal",
    outcome.thrown instanceof Refusal && outcome.thrown.code === "commit_unresolved",
    outcome.thrown instanceof Error ? `${outcome.thrown.name}: ${outcome.thrown.message.slice(0, 120)}` : String(outcome.thrown),
  )
  check("the commit was sent once", outcome.backend.commits === 1, `commits=${outcome.backend.commits}`)
  check(
    "the outstanding token is recorded so the next sync reconciles it",
    outcome.unresolved.get(outcome.sessionID)?.fold_token === "f1",
    JSON.stringify([...outcome.unresolved.entries()]).slice(0, 160),
  )
  check(
    "the log does not say the daemon refused the commit",
    !outcome.logged.some((line) => line.includes("the daemon refused the commit")),
    outcome.logged.join(" | ").slice(0, 160),
  )
}

// 2. Control: a real refusal is still a refusal.
{
  const outcome = await run(new DaemonError("bad_request", "the commit names no fold this session holds"), "refused")
  check(
    "a real refusal is not reported as an unresolved commit",
    !(outcome.thrown instanceof Refusal && outcome.thrown.code === "commit_unresolved"),
    outcome.thrown instanceof Error ? outcome.thrown.message.slice(0, 120) : "turn continued",
  )
  check(
    "a real refusal is logged as the daemon refusing the commit",
    outcome.logged.some((line) => line.includes("the daemon refused the commit")),
    outcome.logged.join(" | ").slice(0, 160),
  )
  check("a real refusal records no unresolved token", !outcome.unresolved.has(outcome.sessionID))
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
