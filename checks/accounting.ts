// Budget accounting for the content the daemon cannot see.
//
// Run: bun checks/accounting.ts
//
// A fold drops the rows a block covers, but `applyProjection` keeps an id-less lowered
// message: a checkpoint and a shell output become `system` messages with no row
// id, so nothing attributes them to a dropped row and they stay in the request.
// The daemon bills the rows it stored, so the projection counts that content as
// folded — correctly, for what it can see — while the provider still reads it.
// A projection is allowed to be a floor; the dispatch verdict is not: it has to be
// sized by the request.
//
// The shim is the only side that sees the lowered request. It measures the array
// it dispatches and hands that size back on the next `sync`; the daemon reports
// the measurement beside its own projection and sizes `dispatch` by the larger of
// the two.
const fs = await import("node:fs/promises")
const os = await import("node:os")
const path = await import("node:path")

const ROOT = path.resolve(import.meta.dir, "..")
const { readSettings } = await import("../plugin/settings.ts")
const settings = await readSettings(`${import.meta.dir}/../project/settings-v2.json`)
const BIN = `${ROOT}/project/target/debug/acp-oc2d`
const LIMIT = 20

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures += 1
}

/** Code points, not UTF-16 units: the daemon's `chars / 4` basis counts
 * characters, and an astral character is one of them. */
function charsOf(text: string): number {
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** The daemon's basis, computed here rather than imported, so the check does not
 * validate the shim's measurement with the shim's own function. */
function sizeOf(messages: ReadonlyArray<unknown>) {
  const chars = charsOf(JSON.stringify(messages))
  return { chars, tokens: Math.ceil(chars / 4), messages: messages.length }
}

// --- the request shape this defect lives in ---------------------------------
//
// One compaction row and one shell row, both lowered to id-less `system`
// messages, folded together with the rows around them.

const rows = [
  { id: "msg_u0", type: "user", raw: { type: "user", text: "please tidy the tree" } },
  {
    id: "msg_cp",
    type: "compaction",
    raw: { type: "compaction", status: "completed", summary: "CHECKPOINT-TEXT: earlier we renamed a.ts to b.ts" },
  },
  {
    id: "msg_sh",
    type: "shell",
    raw: { type: "shell", command: "ls -la /src", status: "completed", output: { output: "SHELL-OUTPUT: b.ts" } },
  },
  { id: "msg_a1", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: "done" }] } },
  { id: "msg_u1", type: "user", raw: { type: "user", text: "thanks" } },
]

const messages = [
  { id: "msg_u0", role: "user", content: [{ type: "text", text: "please tidy the tree" }] },
  { role: "system", content: [{ type: "text", text: "CHECKPOINT-TEXT: earlier we renamed a.ts to b.ts" }] },
  { role: "system", content: [{ type: "text", text: "SHELL-OUTPUT: b.ts" }] },
  { id: "msg_a1", role: "assistant", content: [{ type: "text", text: "done" }] },
  { id: "msg_u1", role: "user", content: [{ type: "text", text: "thanks" }] },
]

Bun.plugin({
  name: "stub-accounting-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { applyProjection, enveloped, handleContext, measure, overheadOf } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")

// --- (1) the daemon sizes its verdict by the shim's measurement -------------

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "acp-oc2-accounting-"))
const child = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
const decoder = new TextDecoder()
let buffer = ""
const pending: ((line: string) => void)[] = []
void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    for (;;) {
      const newline = buffer.indexOf("\n")
      if (newline === -1) break
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line) continue
      const waiter = pending.shift()
      if (!waiter) throw new Error(`a reply arrived with no request waiting: ${line.slice(0, 120)}`)
      waiter(line)
    }
  }
})()
const call = async (request: unknown): Promise<any> => {
  const answer = new Promise<string>((resolve) => pending.push(resolve))
  child.stdin.write(`${JSON.stringify(request)}\n`)
  await child.stdin.flush()
  return JSON.parse(await answer)
}

try {
  const first = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows })
  check("the first sync proposes a fold", Boolean(first.fold), JSON.stringify(first.fold))
  check("nothing has been measured yet", (first.budget?.observed ?? null) === null, JSON.stringify(first.budget?.observed))

  const summary = "tidied up; a.ts is b.ts"
  const commit = await call({ op: "commit", session: "ses_accounting", fold: first.fold?.id, summary })
  const drop = new Set<string>(commit.drop ?? [])
  const request = applyProjection(messages as any, commit.projection ?? []) as typeof messages
  const dispatched = sizeOf(request)

  check("the drop list names the folded rows", drop.has("msg_u0") && drop.has("msg_cp"), JSON.stringify([...drop]))
  // An ordered projection names the rows it keeps, but a lowered row has no id to
  // name. Nothing attributes the checkpoint or the shell output to the row the
  // daemon folded, so the shim carries them: dropping content on a guess is the
  // one thing a projection may not do. The consequence is honest and visible —
  // the request is larger than the daemon's own projection, and the measurement
  // the shim hands back is what the next verdict is sized by.
  check(
    "a lowered row the projection cannot name is carried, not dropped",
    request.some((m: any) => m.content?.some((p: any) => String(p.text ?? "").startsWith("CHECKPOINT-TEXT"))),
    JSON.stringify(request),
  )
  check(
    "the summary stands where the shadows stood",
    request.some((m: any) => m.content?.some((p: any) => String(p.text ?? "").includes("a.ts is b.ts"))),
    JSON.stringify(request),
  )
  // The block covers two rows the request cannot name (the lowered checkpoint and
  // shell output). Its stated position is still the named row in front of them,
  // which is the row the kernel rendered it at — the anchor the shim uses.
  check(
    "the position it names is the first row it covers, which this request carries",
    (commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]?.at === "msg_u0" &&
      (commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]?.covers?.[0] === "msg_u0",
    JSON.stringify((commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]),
  )
  check(
    "the projection is smaller than the request the shim dispatches",
    typeof commit.budget?.tokens === "number" && commit.budget.tokens < dispatched.tokens,
    `projection=${commit.budget?.tokens} request=${dispatched.tokens}`,
  )
  check("the check's request is over the window it sets", dispatched.tokens > LIMIT, `request=${dispatched.tokens} limit=${LIMIT}`)

  // The shim reports the size of the request it dispatched on the previous turn.
  const second = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows, measured: dispatched })
  const budget = second.budget
  check(
    "the daemon keeps its own projection",
    budget?.tokens === commit.budget?.tokens,
    `projection=${budget?.tokens} commit=${commit.budget?.tokens}`,
  )
  check(
    "the shim's measurement is reported beside it",
    budget?.observed?.tokens === dispatched.tokens && budget?.observed?.chars === dispatched.chars && budget?.observed?.messages === dispatched.messages,
    JSON.stringify(budget?.observed),
  )
  check(
    "dispatch is sized by the request, not by the rows",
    budget?.dispatch_tokens === dispatched.tokens,
    `dispatch_tokens=${budget?.dispatch_tokens} request=${dispatched.tokens}`,
  )
  check(
    "an over-window request is called unsafe",
    budget?.dispatch === "unsafe",
    `dispatch=${budget?.dispatch} dispatch_tokens=${budget?.dispatch_tokens} limit=${budget?.limit}`,
  )

  // The verdict on the turn the fold landed had no measurement to work from, so it
  // was sized on the daemon's own projection — an estimate over the rows it holds,
  // not the request the provider received. That is the first-turn gap, and it is a
  // gap in the advice, not a hard budget: nothing here refuses a dispatch, and the
  // only hard limit is the provider's window, which this daemon cannot see.
  check(
    "the turn the fold landed had no measurement of the request",
    (commit.budget?.observed ?? null) === null,
    JSON.stringify(commit.budget?.observed),
  )
  check(
    "that verdict measured the projection, not the request",
    commit.budget?.dispatch_tokens === commit.budget?.tokens && dispatched.tokens > (commit.budget?.dispatch_tokens ?? 0),
    `dispatch_tokens=${commit.budget?.dispatch_tokens} projection=${commit.budget?.tokens} request=${dispatched.tokens}`,
  )
  check(
    "its scope says which of the two it counted",
    commit.budget?.scope === "hook-visible messages" && commit.budget?.basis === "chars/4 estimate",
    JSON.stringify({ scope: commit.budget?.scope, basis: commit.budget?.basis }),
  )

  // A measurement that is not a sane size is ignored, not guessed at: the last
  // good measurement stands and the projection keeps describing the rows.
  const bogus = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows, measured: { tokens: 5, chars: 20, messages: 0 } })
  check(
    "an unusable measurement is not believed",
    bogus.budget?.observed?.tokens === dispatched.tokens,
    JSON.stringify(bogus.budget?.observed),
  )

  // A request inside the window stays safe, so the verdict is not simply "unsafe
  // whenever a measurement exists".
  const roomy = await call({ op: "sync", session: "ses_accounting", limit: 100_000, rows, measured: dispatched })
  check("a measured request inside the window is safe", roomy.budget?.dispatch === "safe", JSON.stringify(roomy.budget && { dispatch: roomy.budget.dispatch, tokens: roomy.budget.tokens, dispatch_tokens: roomy.budget.dispatch_tokens, limit: roomy.budget.limit }))

  // --- the same-turn overhead: prompt and tool schemas ---------------------
  //
  // These bytes have no row and no message: they arrive on the hook the request
  // comes from, so they are same-turn evidence and not a constant.

  check(
    "a turn that reported no overhead is unknown, not zero",
    (roomy.budget?.overhead ?? null) === null && roomy.budget?.request_safety === "unknown" && roomy.budget?.request_tokens === null,
    JSON.stringify({ overhead: roomy.budget?.overhead, request_safety: roomy.budget?.request_safety, request_tokens: roomy.budget?.request_tokens }),
  )

  const overhead = { chars: 1200, system: 800, tools: 400 }
  const sized = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows, measured: dispatched, overhead })
  const sizedRequest = dispatched.tokens + Math.ceil(overhead.system / 4) + Math.ceil(overhead.tools / 4)
  check(
    "the overhead is reported for this turn",
    sized.budget?.overhead?.chars === overhead.chars && sized.budget?.overhead?.system === overhead.system && sized.budget?.overhead?.tools === overhead.tools,
    JSON.stringify(sized.budget?.overhead),
  )
  check(
    "the request is the messages plus the overhead, counted once",
    sized.budget?.request_tokens === sizedRequest && sized.budget?.dispatch_tokens === dispatched.tokens,
    `request=${sized.budget?.request_tokens} expected=${sizedRequest} dispatch_tokens=${sized.budget?.dispatch_tokens}`,
  )
  check("an over-window request is unsafe", sized.budget?.request_safety === "unsafe", `request_safety=${sized.budget?.request_safety}`)

  // The host builds its tool set per turn; a schemas change has to move the number.
  const grown = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows, measured: dispatched, overhead: { chars: 5200, system: 800, tools: 4400 } })
  check(
    "a grown tool set moves the request estimate",
    grown.budget?.request_tokens === dispatched.tokens + Math.ceil(800 / 4) + Math.ceil(4400 / 4),
    `request=${grown.budget?.request_tokens}`,
  )

  // A report whose parts do not add to its total is refused, and the turn then has
  // no overhead evidence — which is unknown, never "nearly zero".
  const sloppy = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows, measured: dispatched, overhead: { chars: 10, system: 800, tools: 400 } })
  check(
    "an overhead that does not add up is refused",
    (sloppy.budget?.overhead ?? null) === null && sloppy.budget?.request_safety === "unknown" && sloppy.budget?.dispatch_tokens === dispatched.tokens,
    JSON.stringify({ overhead: sloppy.budget?.overhead, request_safety: sloppy.budget?.request_safety }),
  )

  // Even inside the window the request is not called safe: the estimate is of the
  // hook's JSON, and the provider lowers it differently.
  const roomyOverhead = await call({ op: "sync", session: "ses_accounting", limit: 100_000, rows, measured: dispatched, overhead })
  check(
    "a request inside the window is under, never safe",
    roomyOverhead.budget?.request_safety === "under" && roomyOverhead.budget?.dispatch === "safe",
    JSON.stringify({ request_safety: roomyOverhead.budget?.request_safety, dispatch: roomyOverhead.budget?.dispatch }),
  )

  // Absent after a turn that reported sizes: unknown again, not the old number.
  const quiet = await call({ op: "sync", session: "ses_accounting", limit: 100_000, rows, measured: dispatched })
  check(
    "an absent overhead does not stand in for the last one",
    (quiet.budget?.overhead ?? null) === null && quiet.budget?.request_safety === "unknown",
    JSON.stringify({ overhead: quiet.budget?.overhead, request_safety: quiet.budget?.request_safety }),
  )

  // --- a fold lapses the measurement ---------------------------------------
  //
  // The number describes the request the old history produced. A commit rewrites
  // that history, so the number must not survive it: the reply that reports the
  // new history has to speak for itself rather than inherit a size from before.

  // The fold above took everything before the kept tail, so a second fold needs
  // new material as well as a tight window: the rows that already stand inside a
  // block are not offered for folding again.
  const grownRows = [
    ...rows,
    { id: "msg_u2", type: "user", raw: { type: "user", text: "and the tests in b.ts pass now that the rename landed" } },
    { id: "msg_u3", type: "user", raw: { type: "user", text: "next: update the imports that still name a.ts" } },
  ]
  const tight = await call({ op: "sync", session: "ses_accounting", limit: LIMIT, rows: grownRows, measured: dispatched })
  check("a fold is due again once the window is tight", Boolean(tight.fold), JSON.stringify(tight.fold))
  const afterFold = await call({
    op: "commit",
    session: "ses_accounting",
    fold: tight.fold?.id,
    // The bound here is a handful of tokens: this fold stands for a small
    // section of a tight window, so the summary has to be as short as the label
    // it carries. A longer one is refused as over bound, which is the behaviour
    // `bound.ts` covers; this section is about what a commit does to a
    // measurement, so it needs a commit to land.
    summary: "second pass",
  })
  check("the second fold commits", afterFold.accept === "committed", String(afterFold.accept))
  check(
    "a fold lapses the measurement instead of ageing it",
    (afterFold.budget?.observed ?? null) === null && afterFold.budget?.dispatch_tokens === afterFold.budget?.tokens,
    JSON.stringify({
      observed: afterFold.budget?.observed,
      tokens: afterFold.budget?.tokens,
      dispatch_tokens: afterFold.budget?.dispatch_tokens,
    }),
  )
} finally {
  child.kill()
  void fs.rm(dir, { recursive: true, force: true })
}

// --- (2) the shim measures the request it dispatches ------------------------

interface Scripted {
  calls: Array<{ request: any; timeoutMs: number }>
  call(request: unknown, timeoutMs: number): Promise<any>
}

function scripted(replies: any[]): Scripted {
  const calls: Array<{ request: any; timeoutMs: number }> = []
  return {
    calls,
    async call(request: unknown, timeoutMs: number) {
      calls.push({ request: request as any, timeoutMs })
      const next = replies.shift()
      if (next === undefined) throw new Error("no scripted reply left")
      if (next instanceof Error) throw next
      // Every reply states the protocol version: the shim refuses a line that
      // does not, and these fixtures predate that envelope.
      return { version: 2, ok: true, verb: "sync", ...(next as Record<string, unknown>) }
    },
  }
}

const sessionMessages = () => [
  { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
  { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
]

function deps(backend: Scripted, measured?: Map<string, any>): any {
  return {
    backend,
    ctx: {
      session: { context: async () => sessionMessages() },
      generate: { text: () => Promise.resolve({ text: "the summary" }) },
    },
    options: { contextLimit: 100_000 },
    windows: new Map(),
    callTimeoutMs: 1_000,
    summaryTimeoutMs: 1_000,
    measured,
    settings,
  }
}

const event = () => ({
  sessionID: "ses_accounting_plugin",
  model: { providerID: "prov", id: "model" },
  messages: sessionMessages(),
  system: [{ type: "text", text: "You are an assistant. Be brief." }],
  tools: { read: { description: "read a file", parameters: { path: "string" } } },
})

// The wire carries the ordered projection now: a block stands exactly where the
// rows it covers stood, so a scripted reply names entries rather than a drop set.
const FOLDED = [
  { kind: "summary", block: 1, text: "S", at: "msg_a", covers: ["msg_a"] },
  { kind: "message", id: "msg_b" },
]
const WHOLE = [
  { kind: "message", id: "msg_a" },
  { kind: "message", id: "msg_b" },
]

{
  const measured = new Map<string, any>()
  const backend = scripted([
    { op: "ok", projection: FOLDED, fold: { token: 1, id: 1, prompt: "P" } },
    { op: "ok", accept: "committed", projection: FOLDED, fold: null },
    { op: "ok", projection: WHOLE, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 } },
  ])
  const first = event()
  await handleContext(deps(backend, measured), first)
  check("the first sync carries no measurement", backend.calls[0]?.request?.measured === undefined, JSON.stringify(backend.calls[0]?.request?.measured))

  const expected = sizeOf(first.messages as any)
  const recorded = measured.get("ses_accounting_plugin")
  check(
    "the shim measures the request it dispatched, after the drop",
    recorded?.tokens === expected.tokens && recorded?.chars === expected.chars && recorded?.messages === expected.messages,
    `${JSON.stringify(recorded)} expected ${JSON.stringify(expected)}`,
  )
  check(
    "the measurement is not the pre-drop request",
    expected.chars !== sizeOf(sessionMessages()).chars,
    `dispatched=${expected.chars} before=${sizeOf(sessionMessages()).chars}`,
  )
  check(
    "the shim's measurement matches the daemon's basis",
    JSON.stringify(measure(first.messages as any)) === JSON.stringify(expected),
    JSON.stringify(measure(first.messages as any)),
  )

  // R5: a commit reply that carries a projection is authoritative. The shim admits
  // that array as it stands — no second sync is spent asking the daemon for the
  // history it has just described — and renders exactly it. The one transformation
  // between the reply and the request is the C4 checkpoint envelope, which
  // `enveloped()` applies to every summary before placement.
  const verbs = backend.calls.map((call: any) => call?.request?.verb)
  check(
    "a committed fold costs one sync and one commit, not a second sync",
    verbs.length === 2 && verbs[0] === "sync" && verbs[1] === "commit",
    verbs.join(","),
  )
  const rendered = JSON.stringify(first.messages)
  const target = JSON.stringify(applyProjection(sessionMessages() as any, enveloped(FOLDED as any) as any))
  check("the hook renders the commit reply's projection, byte for byte", rendered === target, `${rendered.slice(0, 120)} vs ${target.slice(0, 120)}`)

  await handleContext(deps(backend, measured), event())
  check(
    "the next sync hands the measurement back",
    backend.calls[2]?.request?.measured?.tokens === expected.tokens,
    JSON.stringify(backend.calls[2]?.request?.measured),
  )
}

{
  // A caller that keeps no measurement sends no size: the field is optional.
  const backend = scripted([{ op: "ok", projection: WHOLE, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 } }])
  await handleContext(deps(backend), event())
  check("a caller without a measurement map behaves as before", backend.calls.length === 1 && backend.calls[0]?.request?.measured === undefined)
}

// --- (3) the shim sizes the prompt and the schemas from the hook event ------

{
  const prompt = [{ type: "text", text: "You are an AI agent running in OpenCode. ".repeat(50) }]
  const tools = { shell: { description: "run a command".repeat(40) }, read: { description: "read a file".repeat(40) } }
  const withParts = { ...event(), system: prompt, tools }
  const sizes = overheadOf(withParts as any)
  check(
    "the shim counts the prompt and the schemas it was handed",
    sizes.system === charsOf(JSON.stringify(prompt)) && sizes.tools === charsOf(JSON.stringify(tools)) && sizes.chars === sizes.system + sizes.tools,
    JSON.stringify(sizes),
  )

  const backend = scripted([{ op: "ok", projection: WHOLE, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 } }])
  await handleContext(deps(backend), withParts as any)
  check(
    "the sizes cross the boundary, not the bytes",
    JSON.stringify(backend.calls[0]?.request?.overhead) === JSON.stringify(sizes) &&
      !JSON.stringify(backend.calls[0]?.request).includes("You are an AI agent"),
    JSON.stringify(backend.calls[0]?.request?.overhead),
  )

  // The tool set is built per turn and the prompt can change with it: a later
  // turn must report its own sizes, never inherit the previous turn's.
  const grownTools = { ...event(), system: prompt, tools: { ...tools, write: { description: "write a file".repeat(80) } } }
  const growing = scripted([{ op: "ok", projection: WHOLE, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 } }])
  await handleContext(deps(growing), grownTools as any)
  const grownSizes = overheadOf(grownTools as any)
  check(
    "a changed tool set is measured again, not remembered",
    grownSizes.tools > sizes.tools && JSON.stringify(growing.calls[0]?.request?.overhead) === JSON.stringify(grownSizes),
    `before=${sizes.tools} after=${grownSizes.tools} sent=${JSON.stringify(growing.calls[0]?.request?.overhead)}`,
  )

  // A host that carries neither part sends nothing, so the daemon can say unknown.
  const bare = { ...event(), system: undefined, tools: undefined }
  const bareBackend = scripted([{ op: "ok", projection: WHOLE, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 } }])
  await handleContext(deps(bareBackend), bare as any)
  check(
    "a hook with neither part reports nothing rather than zero",
    bareBackend.calls[0]?.request?.overhead === undefined,
    JSON.stringify(bareBackend.calls[0]?.request?.overhead),
  )
}

// --- (4) an id-less message that changes is measured again ------------------
//
// A preserved id-less message is content the daemon never holds as a row, and it
// can change between turns. The measurement has to describe the array of the turn
// it was taken on, not the one before it.

{
  const idless = (size: number) => [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
    { role: "system", content: [{ type: "text", text: `checkpoint: ${"x".repeat(size)}` }] },
  ]
  let current = idless(10)
  const measured = new Map<string, any>()
  // The id-less checkpoint is carried automatically, in the place it arrived in,
  // so the projection names only the row the summary stands for.
  const kept = [{ kind: "summary", block: 1, text: "S", at: "msg_a", covers: ["msg_a"] }]
  const reply = (extra: Record<string, unknown> = {}) => ({ op: "ok", projection: kept, fold: null, budget: { dispatch: "safe", tokens: 40, limit: 100_000 }, ...extra })
  const backend = scripted([
    reply({ fold: { token: 1, id: 1, prompt: "P" } }),
    reply({ accept: "committed" }),
    reply(),
    reply(),
    reply(),
  ])
  const driven = {
    ...deps(backend, measured),
    ctx: { session: { context: async () => current }, generate: { text: () => Promise.resolve({ text: "the summary" }) } },
  }

  await handleContext(driven as any, { ...event(), messages: current })
  const small = measured.get("ses_accounting_plugin")
  check("the unchanged id-less message is measured", typeof small?.chars === "number" && small.messages === 2, JSON.stringify(small))

  current = idless(4000)
  await handleContext(driven as any, { ...event(), messages: current })
  const grown = measured.get("ses_accounting_plugin")
  check(
    "an id-less message that grows is measured again, not remembered",
    grown.chars > small.chars && grown.messages === small.messages,
    `before=${small.chars} after=${grown.chars}`,
  )

  // The stale entry is dropped rather than sent: a number that describes the
  // previous turn's array must not be handed to the daemon as this turn's size.
  check(
    "the earlier measurement is not handed back once it is stale",
    backend.calls[2]?.request?.measured === undefined,
    JSON.stringify(backend.calls[2]?.request?.measured),
  )

  await handleContext(driven as any, { ...event(), messages: current })
  check(
    "the grown measurement is the one handed back",
    backend.calls[3]?.request?.measured?.chars === grown.chars,
    `handed=${backend.calls[3]?.request?.measured?.chars} measured=${grown.chars}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
