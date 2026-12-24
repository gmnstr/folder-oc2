/**
 * Every per-session collection of the plugin that lives as long as the process is bounded.
 *
 * - 1,000 sessions, one ordinary request each: the replaceable caches (`measured`, `held`,
 *   the detached `sent`) and the module-level checkpoint maps stay at or under 256 entries,
 *   and the newest sessions are the ones kept.
 * - A session that returns after it was forgotten still works: its rows go out in full.
 *
 * Run: bun checks/session-bounds.ts
 */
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

const { handleContext, EventLog } = (await import("../plugin/index.ts")) as any
const { checkpointSizes, registerCheckpoint, rememberTrigger } = (await import("../plugin/checkpoint.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-session-bounds-"))
const settings = await readSettings(SHIPPED)
const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const CAP = 256
const SESSIONS = 1_000

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
function event(messages: unknown, sessionID: string) {
  return { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}
/** A daemon that answers every sync as within budget, with a held pair and a rows base. */
function daemon() {
  const requests: any[] = []
  return {
    requests,
    async call(request: any): Promise<any> {
      requests.push(request)
      if (request.verb !== "sync") return { version: 2, ok: true, verb: request.verb, applied: true }
      const rows = Array.isArray(request.rows) ? request.rows.length : 0
      return {
        version: 2,
        ok: true,
        verb: "sync",
        target_tokens: Number(request.target_tokens),
        terminal: { kind: "within" },
        state: "within",
        tokens: 300,
        moves: [],
        held: { count: rows, digest: "0123456789abcdef" },
        rows_base: { token: `t${request.session}`, count: rows },
      }
    },
  }
}

const backend = daemon()
const dir = join(root, "state")
mkdirSync(dir, { recursive: true })
const deps: any = {
  backend,
  ctx: { session: { context: async () => [] }, generate: { text: () => new Promise(() => undefined) } },
  options: {},
  windows: new Map([[KEY, 200_000]]),
  settings,
  requests: new Map(),
  measured: new Map(),
  held: new Map(),
  calibration: new Map(),
  variants: new Map(),
  outputs: new Map(),
  enabled: true,
  events: EventLog.open(dir),
  notify: { show: () => undefined },
  unresolved: new Map(),
}

// The ledger tool's invocation count and trigger statement are per session too.
const specs: any[] = []
await registerCheckpoint(
  { tool: { transform: async (fn: (editor: unknown) => void) => fn({ add: (spec: unknown) => specs.push(spec), list: () => [] }) } },
  { dir },
)
const ledger = specs[0]

const ids = Array.from({ length: SESSIONS }, (_, i) => `ses_${i}`)
const rowsOf = (sid: string, extra: number) => [user(`${sid}-a`, "one"), user(`${sid}-b`, "two"), user(`${sid}-c`, "three"), ...Array.from({ length: extra }, (_, k) => user(`${sid}-x${k}`, "more"))]

for (const sid of ids) {
  await handleContext(deps, event(rowsOf(sid, 0), sid))
  rememberTrigger(sid, { state: "live" })
  await ledger.execute({}, { sessionID: sid })
}

const bounded = (name: string, size: number | undefined) =>
  check(`${name} holds at most ${CAP} sessions after ${SESSIONS}`, (size ?? 0) <= CAP, `size ${size}`)
bounded("measured", deps.measured.size)
bounded("held", deps.held.size)
bounded("detached sent", deps.detached?.sent.size)
bounded("detached known", deps.detached?.known.size)
bounded("requests", deps.requests.size)
const sizes = checkpointSizes()
bounded("checkpoint triggers", sizes.triggers)
bounded("checkpoint invocations", sizes.invocations)
check(
  "the newest sessions are the ones kept in measured",
  JSON.stringify([...deps.measured.keys()]) === JSON.stringify(ids.slice(-CAP)),
  `first ${[...deps.measured.keys()][0]}`,
)

// A session forgotten long ago returns: it sends every row again, with no base named.
backend.requests.length = 0
const returning = ids[0]
await handleContext(deps, event(rowsOf(returning, 1), returning))
const sync = backend.requests.find((request) => request.verb === "sync" && request.session === returning)
check(
  "a returning evicted session sends every row again",
  sync !== undefined && sync.base === undefined && Array.isArray(sync.rows) && sync.rows.length === 4,
  `base ${JSON.stringify(sync?.base ?? null)}, rows ${sync?.rows?.length}`,
)

console.log(failures === 0 ? "all session-bounds checks passed" : `${failures} session-bounds check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
