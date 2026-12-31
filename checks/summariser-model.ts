/**
 * The summary model: a fold is written at the cheapest variant of the conversation's
 * own model, and the conversation keeps the variant the user chose.
 *
 * Run: bun checks/summariser-model.ts
 *
 * The defect these pin: the fold summariser sits on the turn's critical path and
 * inherited the conversation's own model reference, variant included. On the
 * deployed profile that is `deepseek/deepseek-flash#high`: 55–120 s per fold, one
 * timeout at 120.119 s, against 7.763 s for an ordinary turn. Reasoning effort is
 * what a summary does not need.
 *
 * The host publishes variants per model — `{variants:[{id:"low"…},{id:"high"…}]}`
 * in the profile, `["low","high","max"]` from `ctx.model.list()` — so the shim asks
 * for them instead of assuming: a model with no `low` variant, a model already at a
 * cheaper variant, and a host that cannot list at all all keep the reference they
 * were given. Nothing here is provider-specific: the provider and model id stay the
 * conversation's, and only `variant` changes.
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

const module = (await import("../plugin/index.ts")) as any
const { handleContext, EventLog } = module
// A tree without the rule fails the assertions below instead of throwing here.
const summaryModelOf: (model: any, variants: any) => any =
  typeof module.summaryModelOf === "function" ? module.summaryModelOf : () => undefined
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-summodel-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const settings = await readSettings(SHIPPED)
const KEY = "deepseek/deepseek-flash"
const HIGH = { providerID: "deepseek", id: "deepseek-flash", variant: "high", limit: { context: 200_000, output: 32_000 } }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

const body = "lorem ipsum dolor sit amet ".repeat(1_850) // ≈ 13,112 daemon tokens
function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}

const projection = [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "Two early rows condensed." }]

/** A daemon that offers one fold, commits it, and is quiet afterwards. */
function foldingDaemon() {
  const syncs: any[] = []
  return {
    syncs,
    async call(request: any) {
      if (request.verb === "commit") return { ...FOLD_OK, projection }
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
          ? { fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows." } }
          : { projection }),
        terminal: { kind: "within" },
      }
    },
  }
}

/** Records every model a generate call was made with, in order. */
function recorder(text = "condensed record") {
  const calls: any[] = []
  const text_ = async (args: any) => {
    calls.push(args.model)
    return { text }
  }
  return { calls, text: text_ }
}

function catalogue(models: unknown[] | { fails: true }) {
  const calls: number[] = []
  return {
    calls,
    list: async () => {
      calls.push(Date.now())
      if (!Array.isArray(models)) throw new Error("catalogue is down")
      return models
    },
  }
}

function harness(stateDir: string, backend: any, generated: ReturnType<typeof recorder>, models?: any, variants?: Map<string, any>) {
  mkdirSync(stateDir, { recursive: true })
  return {
    events: EventLog.open(stateDir),
    deps: {
      backend,
      ctx: {
        session: { context: async () => [] },
        generate: { text: generated.text },
        experimental: { generate: { text: generated.text } },
        ...(models === undefined ? {} : { model: models }),
      },
      options: {},
      windows: new Map([[KEY, 200_000]]),
      settings,
      requests: new Map(),
      calibration: new Map(),
      ...(variants === undefined ? {} : { variants }),
      enabled: true,
    },
  }
}

function event(messages: unknown, model: any, sessionID: string) {
  return { sessionID, model, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}

const rows = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

// ---------------------------------------------------------------------------
// 1: the rule itself. Only a `high` reference with a listed `low` variant moves.
// ---------------------------------------------------------------------------
{
  const chosen: any = summaryModelOf(HIGH, ["low", "high", "max"])
  check(
    "a high reference with a listed low variant is written at low",
    chosen?.variant === "low" && chosen?.providerID === "deepseek" && chosen?.id === "deepseek-flash",
    JSON.stringify(chosen),
  )
  check("the reference it was given is not edited in place", HIGH.variant === "high", HIGH.variant)
  check(
    "a model that lists no low variant keeps the reference it was given",
    summaryModelOf(HIGH, ["high", "max"]) === HIGH,
  )
  check("a host that cannot list variants keeps the reference it was given", summaryModelOf(HIGH, null) === HIGH)
  const already = { ...HIGH, variant: "low" }
  check("a reference already below high is left alone", summaryModelOf(already, ["low", "high"]) === already)
  const unstated = { providerID: "deepseek", id: "deepseek-flash" }
  const unstatedChosen: any = summaryModelOf(unstated, ["low", "high"])
  check(
    "a reference with no variant uses the lowest advertised variant",
    unstatedChosen?.variant === "low" && unstatedChosen?.providerID === "deepseek" && unstatedChosen?.id === "deepseek-flash",
    JSON.stringify(unstatedChosen),
  )
  check("a missing model is not a crash", summaryModelOf(undefined, ["low"]) === undefined)
}

// ---------------------------------------------------------------------------
// 2: a real fold, at high, with the catalogue offering low.
// ---------------------------------------------------------------------------
{
  const generated = recorder()
  const models = catalogue([{ providerID: "deepseek", id: "deepseek-flash", variants: [{ id: "low" }, { id: "high" }, { id: "max" }] }])
  const { deps } = harness(join(root, "low"), foldingDaemon(), generated, models)
  const e = event(rows(), HIGH, "ses_low")
  await handleContext(deps, e)

  check("the summary was asked for exactly once", generated.calls.length === 1, `${generated.calls.length}`)
  const asked: any = generated.calls[0] ?? {}
  check(
    "the summary call names the same provider and model at the low variant",
    asked.providerID === "deepseek" && asked.id === "deepseek-flash" && asked.variant === "low",
    JSON.stringify(asked),
  )
  check("the conversation's own model is still the high variant", (e.model as any)?.variant === "high", JSON.stringify(e.model))
  check("the catalogue was asked once", models.calls.length === 1, `${models.calls.length}`)
}

// ---------------------------------------------------------------------------
// 3: no low variant — the summary keeps the reference, nothing is invented.
// ---------------------------------------------------------------------------
{
  const generated = recorder()
  const models = catalogue([{ providerID: "deepseek", id: "deepseek-flash", variants: [{ id: "high" }, { id: "max" }] }])
  const { deps } = harness(join(root, "no-low"), foldingDaemon(), generated, models)
  await handleContext(deps, event(rows(), HIGH, "ses_no_low"))

  const asked: any = generated.calls[0] ?? {}
  check(
    "a model with no low variant is summarised at the variant it was given",
    generated.calls.length === 1 && asked.variant === "high" && asked.providerID === "deepseek",
    JSON.stringify(asked),
  )
}

// ---------------------------------------------------------------------------
// 4: the catalogue is unavailable or broken — still no invention, and no lost fold.
// ---------------------------------------------------------------------------
{
  const generated = recorder()
  const { deps } = harness(join(root, "no-catalogue"), foldingDaemon(), generated)
  await handleContext(deps, event(rows(), HIGH, "ses_no_catalogue"))
  const asked: any = generated.calls[0] ?? {}
  check(
    "a host with no model catalogue summarises at the variant it was given",
    generated.calls.length === 1 && asked.variant === "high",
    JSON.stringify(asked),
  )
}

{
  const generated = recorder()
  const broken = catalogue({ fails: true })
  const { deps } = harness(join(root, "broken-catalogue"), foldingDaemon(), generated, broken)
  await handleContext(deps, event(rows(), HIGH, "ses_broken"))
  const asked: any = generated.calls[0] ?? {}
  check(
    "a catalogue that throws summarises at the variant it was given",
    generated.calls.length === 1 && asked.variant === "high",
    JSON.stringify(asked),
  )
}

// ---------------------------------------------------------------------------
// 5: the answer is memoised per model, so a second fold does not re-ask.
// ---------------------------------------------------------------------------
{
  const generated = recorder()
  const models = catalogue([{ providerID: "deepseek", id: "deepseek-flash", variants: [{ id: "low" }, { id: "high" }] }])
  const cache = new Map<string, any>()
  const { deps } = harness(join(root, "memo"), foldingDaemon(), generated, models, cache)
  await handleContext(deps, event(rows(), HIGH, "ses_memo"))
  check(
    "the catalogue's answer is cached under the model's own key",
    JSON.stringify(cache.get(KEY)) === JSON.stringify(["low", "high"]),
    JSON.stringify([...(cache.entries?.() ?? [])]),
  )
}

// ---------------------------------------------------------------------------
// 6: an ordinary turn — no fold, no summary, no model call at all.
// ---------------------------------------------------------------------------
{
  const generated = recorder()
  const quiet = {
    async call(request: any) {
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: 300,
        target_tokens: Number(request.target_tokens),
        moves: [],
        terminal: { kind: "within" },
      }
    },
  }
  const models = catalogue([{ providerID: "deepseek", id: "deepseek-flash", variants: [{ id: "low" }] }])
  const { deps } = harness(join(root, "quiet"), quiet, generated, models)
  await handleContext(deps, event([user("u1", "a short turn")], HIGH, "ses_quiet"))
  check("a turn that folds nothing writes no summary", generated.calls.length === 0, `${generated.calls.length}`)
  check("and does not ask the catalogue for variants", models.calls.length === 0, `${models.calls.length}`)
}

// ---------------------------------------------------------------------------
// 7: OpenCode's hooks name the model without its limits. The answer's limit comes from the
// catalogue: a smaller one is respected, a larger one is used up to 32,000 tokens, and a host
// that cannot say leaves the configured floor.
// ---------------------------------------------------------------------------
{
  const BARE = { providerID: "deepseek", id: "deepseek-flash" }
  const quiet = {
    async call(request: any) {
      return { version: 2, ok: true, verb: "sync", state: "within", tokens: 300, target_tokens: Number(request.target_tokens), moves: [], terminal: { kind: "within" } }
    },
  }
  const askedFor = async (name: string, models: any, turns = 1) => {
    const { deps } = harness(join(root, name), quiet, recorder(), models)
    ;(deps as any).outputs = new Map()
    let last = 0
    for (let turn = 0; turn < turns; turn++) {
      const e = event([user("u1", `a short turn ${turn}`)], BARE, `ses_${name}`)
      await handleContext(deps, e)
      last = Number((e.options as any).maxTokens)
    }
    return last
  }
  const entry = (output: number) => [{ providerID: "deepseek", id: "deepseek-flash", variants: [], limit: { context: 200_000, output } }]
  const small = catalogue(entry(4_096))
  const smallAsked = await askedFor("out-small", small, 2)
  check("a model with a small output limit is asked for no more than it", smallAsked === 4_096, `${smallAsked}`)
  check("a found output limit is remembered", small.calls.length === 1, `${small.calls.length}`)
  const large = await askedFor("out-large", catalogue(entry(131_072)))
  check("a model with a large output limit is asked for up to 32,000", large === 32_000, `${large}`)
  const other = await askedFor("out-other", catalogue([{ providerID: "elsewhere", id: "deepseek-flash", limit: { output: 1_000 } }]))
  check("another provider's entry of the same name is not used", other === settings.output_reserve_floor, `${other}`)
  const down = catalogue({ fails: true })
  const downAsked = await askedFor("out-down", down, 2)
  check("a host that cannot say leaves the configured floor, and is asked again", downAsked === settings.output_reserve_floor && down.calls.length === 2, `${downAsked} after ${down.calls.length} calls`)
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
