#!/usr/bin/env bun
// The no-tools line is on the first summary attempt as well as on the retry, on the session route,
// on the stateless route, and on the stateless fallback of the session route. Each prompt carries it
// once, at its end. Bare run; exits non-zero on a fault.
import { throughResponseHook } from "./support/provider-response.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { wireSummaryRoute, summaryWork } = (await import("../plugin/index.ts")) as any

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const SID = "s-first"
const HIGH = { providerID: "p", id: "m", variant: "high" }
const LOW = { providerID: "p", id: "m", variant: "low" }
const PROMPT = "Condense the two rows.\nKeep \"exact\" values."
const LINE = "Do not use any tools; only the summary text is wanted."

/** The prompt a request carries, without the plugin's mark at its end. */
function unmarked(text: string): string {
  return text.replace(/\n\[folder-oc2 summary request [0-9a-f-]{36}\]$/, "")
}
/** The prompt ends with the line, and the line is in it once. */
function carriesLineOnce(text: string): boolean {
  const prompt = unmarked(text)
  return prompt.endsWith(`\n${LINE}`) && prompt.split(LINE).length === 2
}

/** A host with a session route (`session.generate` through the response hook) and a stateless route. */
function host(options: { answers?: string[]; statelessAnswers?: string[]; lose?: boolean } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sent: string[] = []
  const stateless: string[] = []
  const answers = [...(options.answers ?? [])]
  const statelessAnswers = [...(options.statelessAnswers ?? [])]
  const ctx: any = {
    model: { list: async () => [{ providerID: "p", id: "m", limit: { output: 64_000 } }] },
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
        if (name !== "http.response") return undefined
        return { dispose: async () => hooks.delete(name) }
      },
      generate: async (input: { prompt: string }) => {
        sent.push(input.prompt)
        if (options.lose === true) throw new Error("the connection was lost")
        const answer = { text: answers.shift() ?? "A summary.", tokens: { input: 900, output: 40, cache: { read: 0, write: 0 } } }
        await throughResponseHook(hooks.get("http.response"), SID, answer.text)
        return answer
      },
    },
    generate: {
      text: async (arg: { prompt: string }) => {
        stateless.push(arg.prompt)
        return { text: statelessAnswers.length > 0 ? statelessAnswers.shift() : "A stateless summary." }
      },
    },
  }
  return { ctx, sent, stateless }
}

async function world(options: Parameters<typeof host>[0] = {}) {
  const stub = host(options)
  const deps: any = { backend: {}, ctx: stub.ctx, outputs: new Map() }
  await wireSummaryRoute(deps, stub.ctx)
  return { deps, stub }
}
const work = (deps: any, wanted: any = { live: true }, model: unknown = LOW) => summaryWork(deps, SID, PROMPT, model, HIGH, wanted, 12_000)

{
  const { deps, stub } = await world({ answers: ["", "A summary."] })
  await work(deps)
  check("the session route makes its two requests", stub.sent.length === 2, `sent ${stub.sent.length}`)
  check("the first session request ends with the no-tools line, once", carriesLineOnce(stub.sent[0] ?? ""), JSON.stringify(stub.sent[0]))
  check("the retry ends with the no-tools line, once", carriesLineOnce(stub.sent[1] ?? ""), JSON.stringify(stub.sent[1]))
  check("the prompt itself is still there, before the line", unmarked(stub.sent[0] ?? "").startsWith(PROMPT) === true)
}
{
  const { deps, stub } = await world({ statelessAnswers: ["", "A stateless summary."] })
  // A summary model other than the session's stays on the stateless route, and both attempts carry the line.
  await work(deps, { live: true }, { providerID: "q", id: "other" })
  check("the stateless route makes its two requests", stub.stateless.length === 2 && stub.sent.length === 0, `stateless ${stub.stateless.length} session ${stub.sent.length}`)
  check("the first stateless request ends with the no-tools line, once", carriesLineOnce(stub.stateless[0] ?? ""), JSON.stringify(stub.stateless[0]))
  check("the stateless retry ends with the no-tools line, once", carriesLineOnce(stub.stateless[1] ?? ""), JSON.stringify(stub.stateless[1]))
}
{
  // The session request is lost: the fallback is the first stateless request, and it carries the line once.
  const { deps, stub } = await world({ lose: true })
  await work(deps)
  check("the fallback request is made on the stateless route", stub.stateless.length === 1, `stateless ${stub.stateless.length}`)
  check("the fallback request ends with the no-tools line, once", carriesLineOnce(stub.stateless[0] ?? ""), JSON.stringify(stub.stateless[0]))
}

if (failures > 0) {
  console.log(`FAIL checks/summary-first-attempt.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/summary-first-attempt.ts: every check passed")
