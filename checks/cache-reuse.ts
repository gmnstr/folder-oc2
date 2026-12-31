// Cache reuse over the real plugin hook and the real `folder-oc2d` daemon.
//
// Run: bun checks/cache-reuse.ts
//
// A made-up session (generated below, no stored data) runs through the plugin's
// context hook. Every request the conversation sends is checked against a simulated
// prompt cache: a request reuses the longest common prefix it shares with any earlier
// request. Sizes are tokens, at four characters a token.
//
// Two figures decide the run:
//   - refused: turns the plugin refused. The shipped profile must refuse none.
//   - resent share: text the conversation sent before and paid again, over everything
//     the conversation could have reused (resent / (cached + resent)). The shipped
//     profile must keep it under 15%.
//   - summary share: the uncached part of the summary requests. A summary asks its short prompt
//     on top of the view the conversation already sent, so it must stay under 10%.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { throughResponseHook } from "./support/provider-response.ts"

Bun.plugin({
  name: "stub",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (s: unknown) => s } } }))
  },
})

const P = (await import("../plugin/index.ts")) as any

const ROOT = join(import.meta.dir, "..")
const SHIPPED_PROFILE = JSON.parse(readFileSync(join(ROOT, "project", "profiles", "default.json"), "utf8"))

const LIMIT = 128000
const SYS = "S".repeat(15300) // the constant prefix of every request: 3,828 tokens
const STEPS = 35
const RESENT_LIMIT = 0.15
const SUMMARY_LIMIT = 0.1

// The prior numbers of the default profile, before the larger folds. They are stated here
// so the same run can show what the 15% figure does on them; nothing else reads them.
const PRIOR_NUMBERS = {
  fold_range_tokens: 20000,
  fold_target_tokens: 2000,
  max_context_pressure: 0.75,
  frontier_cap: 2,
  wide_merge_width: 1,
  summary_prompt_chars: 120000,
}

// The made-up session. Four steps in five are bursts of 8 to 10 file reads of about
// 12,000 characters; the fourth in five is one read of about 16,000 characters. Every
// read carries its own marker, so no two rows are alike.
function sessionSteps(): string[][] {
  const sentence = "the retry helper keeps its shape and the ledger records each decision. "
  const body = (text: string, chars: number) => (text + sentence.repeat(Math.ceil(chars / sentence.length))).slice(0, chars)
  const steps: string[][] = []
  for (let i = 0; i < STEPS; i++) {
    if (i % 4 === 3) {
      steps.push([body(`file ${i} single read\n`, 16000)])
    } else {
      const reads = 8 + (i % 3)
      steps.push(Array.from({ length: reads }, (_, j) => body(`file ${i}.${j} read\n`, 12000)))
    }
  }
  return steps
}

const lcp = (a: string, b: string) => {
  let lo = 0
  let hi = Math.min(a.length, b.length)
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (a.slice(0, mid) === b.slice(0, mid)) lo = mid
    else hi = mid - 1
  }
  return lo
}

interface Arm {
  label: string
  set: Record<string, unknown>
}

interface Figures {
  refused: number
  folds: number
  sent: number
  cached: number
  resent: number
  summariesSent: number
  summariesCached: number
  summaries: number
}

async function runArm(arm: Arm): Promise<Figures> {
  const profile = { ...SHIPPED_PROFILE, ...arm.set }
  const dir = mkdtempSync(join(tmpdir(), "cache-reuse-"))
  const profileFile = join(dir, "profile.json")
  writeFileSync(profileFile, JSON.stringify(profile))
  const settings = P.parseSettings(profile)
  const proc = Bun.spawn(daemonArgv(join(dir, "state"), [], profileFile), { stdin: "pipe", stdout: "pipe", stderr: "ignore" })

  const waiting: Array<(reply: any) => void> = []
  let buffered = ""
  const decoder = new TextDecoder()
  void (async () => {
    for await (const chunk of proc.stdout as any) {
      buffered += decoder.decode(chunk, { stream: true })
      for (let at = buffered.indexOf("\n"); at >= 0; at = buffered.indexOf("\n")) {
        const line = buffered.slice(0, at)
        buffered = buffered.slice(at + 1)
        if (line.trim()) waiting.shift()?.(JSON.parse(line))
      }
    }
  })()
  const call = (request: unknown) =>
    new Promise<any>((ok) => {
      waiting.push(ok)
      proc.stdin.write(JSON.stringify(request) + "\n")
      ;(proc.stdin as any).flush?.()
    })

  // Requests the conversation has sent, for the simulated cache.
  const sent: string[] = []
  const cacheOf = (wire: string) => {
    let best = 0
    for (const earlier of sent) best = Math.max(best, lcp(earlier, wire))
    sent.push(wire)
    if (sent.length > 40) sent.shift()
    return best
  }

  // Summaries answer after one step, as a real model call would: the clock moves on.
  let step = 0
  const queue: Array<{ at: number; go: () => void }> = []
  const later = () => new Promise<void>((go) => queue.push({ at: step + 1, go }))
  let asked = 0
  let summariesSent = 0
  let summariesCached = 0
  let want = 2000
  let lastToken = ""
  let folds = 0
  let refused = 0
  const answer = async (wire: string) => {
    asked++
    const hit = cacheOf(wire)
    summariesSent += wire.length
    summariesCached += hit
    await later()
    // The fake summary has the size the fold asked for: the writing target at four
    // characters a token.
    const unit = `Decision ${asked}: the helper keeps its shape and the ledger is right. `
    const sizeChars = want * 4
    return `Constraints:\n- none\nEnd constraints.\nGoal: part ${asked}\n` + unit.repeat(Math.ceil(sizeChars / unit.length)).slice(0, sizeChars)
  }

  // Every hook a name has, as the host keeps them: the turn's response hook and a summary's own watch.
  const hooks = new Map<string, any[]>()
  const fire = (name: string) => (event: any) => {
    for (const handler of hooks.get(name) ?? []) handler(event)
  }
  // The plugin keeps per-session state for the life of the process, so every arm
  // gets a session of its own.
  const SID = `cache-reuse-${arm.label.replace(/\W+/g, "-")}`
  const model = { providerID: "p", id: "m" }
  const history: any[] = [{ id: "msg_0000", role: "user", content: [{ type: "text", text: "Fix the retry helper and keep a review ledger. ".repeat(20) }] }]
  const ctx: any = {
    model: { list: async () => [{ providerID: "p", id: "m", limit: { context: LIMIT, output: 8000 } }] },
    session: {
      context: async () => ({ messages: structuredClone(history) }),
      hook: async (name: string, handler: any) => {
        hooks.set(name, [...(hooks.get(name) ?? []), handler])
        return { dispose: async () => hooks.set(name, (hooks.get(name) ?? []).filter((one) => one !== handler)) }
      },
      generate: async (input: any) => {
        const event: any = {
          sessionID: SID,
          model,
          agent: "build",
          system: [],
          tools: {},
          options: {},
          // The turn is still answering, so the host holds an unfinished answer behind its rows.
          messages: [...structuredClone(history), { id: "msg_live", role: "assistant", content: [{ type: "tool-call", id: "live", name: "read", input: {} }] }, { id: "prompt", role: "user", content: [{ type: "text", text: input.prompt }] }],
        }
        fire("generate")(event)
        const text = await answer(SYS + JSON.stringify(event.messages))
        await throughResponseHook(fire("http.response"), SID, text, {})
        return { text, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 1, write: 0 } }, cost: 0 }
      },
    },
    generate: { text: async (request: any) => ({ text: await answer("STATELESS " + request.prompt) }) },
  }

  const deps: any = {
    settings,
    outputs: new Map(),
    events: { append() {} },
    options: { contextLimit: LIMIT },
    windows: new Map([["p/m", LIMIT]]),
    ctx,
    backend: {
      call: async (request: any) => {
        const reply = await call({ version: 2, ...request })
        if (reply.fold && reply.fold.token !== lastToken) {
          lastToken = reply.fold.token
          want = reply.fold.summary_target_tokens ?? want
        }
        if (request.verb === "commit" && reply.ok !== false) folds++
        return reply
      },
    },
  }

  await P.wireHandoff(deps, ctx, { holds: false })

  const settle = async () => {
    for (let i = 0; i < 4; i++) await Bun.sleep(8)
  }
  const figures: Figures = { refused: 0, folds: 0, sent: 0, cached: 0, resent: 0, summariesSent: 0, summariesCached: 0, summaries: 0 }
  const steps = sessionSteps()
  for (step = 0; step < steps.length; step++) {
    const i = step
    history.push({
      id: `msg_a${i}`,
      role: "assistant",
      content: [{ type: "text", text: `Step ${i}.` }, ...steps[i].map((_, j) => ({ type: "tool-call", id: `c${i}_${j}`, name: "read", input: { path: `f${i}_${j}` } }))],
    })
    for (const [j, text] of steps[i].entries()) {
      history.push({ role: "tool", content: [{ type: "tool-result", id: `c${i}_${j}`, name: "read", result: { type: "text", value: text } }] })
    }
    const due = queue.filter((q) => q.at <= step)
    for (const q of due) {
      queue.splice(queue.indexOf(q), 1)
      q.go()
    }
    if (due.length) await settle()

    const event: any = { sessionID: SID, model, agent: "build", messages: structuredClone(history), options: {}, system: [], tools: {} }
    // A turn that has to wait for a summary gets it: the clock moves on.
    let over = false
    const run = P.handleContext(deps, event).then(
      () => (over = true),
      () => {
        over = true
        refused++
        event.refused = true
      },
    )
    while (!over) {
      await Bun.sleep(4)
      if (!over) await Bun.sleep(25)
      if (!over) for (const q of queue.splice(0)) q.go()
    }
    await run
    if (event.refused) continue

    fire("http.request")({ sessionID: SID })
    const wire = SYS + JSON.stringify(event.messages)
    const hit = cacheOf(wire)
    const added = JSON.stringify(history.slice(-1 - steps[i].length)).length
    figures.sent += wire.length
    figures.cached += hit
    figures.resent += Math.max(0, wire.length - hit - added)
    // The answer begins: a background fold may now ask for its summary.
    await throughResponseHook(fire("http.response"), SID, "Reading on.", { kind: "primary" })
    await settle()
  }

  figures.refused = refused
  figures.folds = folds
  figures.summaries = asked
  figures.summariesSent = summariesSent
  figures.summariesCached = summariesCached
  proc.kill()
  rmSync(dir, { recursive: true, force: true })
  return figures
}

const k = (chars: number) => `${Math.round(chars / 4000)}k`
const pct = (part: number, whole: number) => (whole === 0 ? "0.0" : ((100 * part) / whole).toFixed(1))

const LARGE_WINDOW_NUMBERS = {
  fold_range_tokens: 45000,
  fold_keep_tail_tokens: 8000,
  max_context_pressure: 0.9,
  protected_recent_tokens: 20000,
  summary_prompt_chars: 300000,
  wide_merge_width: 4,
}

const ARMS: Arm[] = [
  { label: "shipped default", set: {} },
  { label: "large window", set: LARGE_WINDOW_NUMBERS },
  { label: "prior numbers", set: PRIOR_NUMBERS },
]

let failures = 0
const started = Date.now()
for (const arm of ARMS) {
  const f = await runArm(arm)
  const share = f.cached + f.resent === 0 ? 0 : f.resent / (f.cached + f.resent)
  const uncached = f.summariesSent - f.summariesCached
  console.log(
    `${arm.label.padEnd(16)} steps ${STEPS} folds ${f.folds} refused ${f.refused} | sent ${k(f.sent)} cached ${k(f.cached)} resent ${k(f.resent)} resent share ${pct(f.resent, f.cached + f.resent)}% | summaries ${f.summaries}: sent ${k(f.summariesSent)} uncached ${k(uncached)} (${pct(uncached, f.summariesSent)}%)`,
  )
  if (arm.label === "shipped default") {
    if (f.refused !== 0) {
      failures++
      console.log(`FAIL the shipped profile refused ${f.refused} turn(s)`)
    }
    if (f.summaries === 0 || uncached >= SUMMARY_LIMIT * f.summariesSent) {
      failures++
      console.log(`FAIL ${pct(uncached, f.summariesSent)}% of the summary requests missed the cache; the limit is ${SUMMARY_LIMIT * 100}%`)
    }
  }
  if (arm.label === "large window") {
    if (f.refused !== 0) {
      failures++
      console.log(`FAIL the large window profile refused ${f.refused} turn(s)`)
    }
    if (share >= RESENT_LIMIT) {
      failures++
      console.log(`FAIL the large window profile resends ${pct(f.resent, f.cached + f.resent)}% of what could be reused; the limit is ${RESENT_LIMIT * 100}%`)
    }
  }
}
const seconds = ((Date.now() - started) / 1000).toFixed(1)
console.log(`${seconds}s`)
if (failures > 0) {
  console.log(`FAIL checks/cache-reuse.ts: ${failures} assertion(s) failed`)
  process.exit(1)
}
console.log("ok   checks/cache-reuse.ts: every check passed")
