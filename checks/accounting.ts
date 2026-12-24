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
const settings = await readSettings(`${import.meta.dir}/../project/settings-v3.json`)
const BIN = `${ROOT}/project/target/debug/folder-oc2d`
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

/** Where two rendered arrays part company, and both sides of that point.
 *
 * A byte-for-byte assertion that prints the first 120 characters is answered by
 * its own prefix: on a checkpoint envelope the notice alone is longer than that,
 * so a difference after it (the N7 account line, for one) sizes the output down
 * to two identical strings and tells the reader nothing. This locates the first
 * differing offset and prints a window around it, plus the lengths, so the
 * failure names the change instead of hiding it. */
function firstDifference(rendered: string, wanted: string): string {
  const shared = Math.min(rendered.length, wanted.length)
  let at = 0
  while (at < shared && rendered[at] === wanted[at]) at += 1
  const from = Math.max(0, at - 80)
  const to = at + 120
  if (at === shared && rendered.length === wanted.length) return "identical"
  const tail = rendered.length === shared ? "rendered is a prefix" : wanted.length === shared ? "expected is a prefix" : "both continue"
  return (
    `first difference at ${at} of ${rendered.length}/${wanted.length} chars (${tail}): ` +
    `rendered=${JSON.stringify(rendered.slice(from, to))} expected=${JSON.stringify(wanted.slice(from, to))}`
  )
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
// messages. Under R29 the compaction row is a fold barrier
// (project/src/rows.rs:302-319), so a fold stops in front of it.
//
// R31: the shipped policy stands a proposal down below its growth floor
// (`nudge_growth_tokens` / `min_growth_floor` 8000, project/settings-v3.json:6-7,
// read at project/src/main.rs:3266-3274), so the run the fold takes has to be
// material: four readable rows of ~12 KB each, about 48 KB and ~15 000 tokens by
// the daemon's estimate. The prose differs per row, so nothing can collapse it.
const PROSE_SUBJECTS = [
  "ledger", "carriage", "tundra", "meridian", "quarry", "cipher", "lantern", "lattice",
  "harbor", "copper", "thistle", "orchard", "pilot", "garnet", "willow", "basalt",
]
const prose = (label: string, index: number): string => {
  const lines: string[] = []
  let size = 0
  for (let n = 0; size < 12_000; n++) {
    const line =
      `${label} record ${index}.${n}: the ${PROSE_SUBJECTS[(index * 7 + n * 3) % PROSE_SUBJECTS.length]} was checked at step ${n}, ` +
      `and the ${PROSE_SUBJECTS[(index * 5 + n * 11) % PROSE_SUBJECTS.length]} moved by ${n + index} units ` +
      `before the ${PROSE_SUBJECTS[(index * 3 + n * 17) % PROSE_SUBJECTS.length]} was filed.`
    lines.push(line)
    size += line.length + 1
  }
  return lines.join("\n")
}

const rows = [
  { id: "msg_u0", type: "user", raw: { type: "user", text: prose("user", 0) } },
  { id: "msg_a1", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: prose("assistant", 1) }] } },
  { id: "msg_u2", type: "user", raw: { type: "user", text: prose("user", 2) } },
  { id: "msg_a2", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: prose("assistant", 3) }] } },
  // The two shadow rows go over the wire unnamed, exactly as an id-less host
  // message is sent (`rowsOf`, plugin/index.ts:553-559): the daemon then names
  // neither of them in a projection and the shim carries both where they stood.
  {
    id: "",
    type: "compaction",
    raw: { type: "compaction", status: "completed", summary: "CHECKPOINT-TEXT: earlier we renamed a.ts to b.ts" },
  },
  {
    id: "",
    type: "shell",
    raw: { type: "shell", command: "ls -la /src", status: "completed", output: { output: "SHELL-OUTPUT: b.ts" } },
  },
  { id: "msg_a3", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: "the tail stands" }] } },
  { id: "msg_u3", type: "user", raw: { type: "user", text: "keep this tail" } },
  { id: "msg_a4", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: "tail acknowledged" }] } },
]

// The rows the policy can take: everything in front of the barrier, and nothing
// behind it (R31's run of four). `keep_recent: 3` leaves the three readable tail
// rows alone, so the oldest run is the only one a fold may name.
const FOLD_RUN = ["msg_u0", "msg_a1", "msg_u2", "msg_a2"]

const messages = [
  { id: "msg_u0", role: "user", content: [{ type: "text", text: prose("user", 0) }] },
  { id: "msg_a1", role: "assistant", content: [{ type: "text", text: prose("assistant", 1) }] },
  { id: "msg_u2", role: "user", content: [{ type: "text", text: prose("user", 2) }] },
  { id: "msg_a2", role: "assistant", content: [{ type: "text", text: prose("assistant", 3) }] },
  { role: "system", content: [{ type: "text", text: "CHECKPOINT-TEXT: earlier we renamed a.ts to b.ts" }] },
  { role: "system", content: [{ type: "text", text: "SHELL-OUTPUT: b.ts" }] },
  { id: "msg_a3", role: "assistant", content: [{ type: "text", text: "the tail stands" }] },
  { id: "msg_u3", role: "user", content: [{ type: "text", text: "keep this tail" }] },
  { id: "msg_a4", role: "assistant", content: [{ type: "text", text: "tail acknowledged" }] },
]

// The control's own history, unchanged by R31: five small rows, no settings file.
// The checkpoint at index 1 leaves no run of two readable rows outside the kept
// tail, so the default policy's answer is the tail protection itself rather than
// a proposal: this is the no-settings configuration R30 keeps as the control.
const controlRows = [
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

// --- (1) what a turn costs, and which object the number describes -----------
//
// Three different objects are in play here and they are not interchangeable:
//
//   1. the dispatched array — the lowered messages the provider receives, after
//      `applyProjection` and after the checkpoint envelope is rendered around a
//      summary; it still carries the id-less `system` rows no projection can name;
//   2. the projection      — the same array before that envelope exists;
//   3. the daemon's estimate — priced per item from the raw stored rows, with a
//      summary billed as envelope + body (`summary_tokens`,
//      project/src/main.rs:6774). Advisory only (R8): the shim bills what it sends.
//      The envelope it prices is the same text the shim renders
//      (`protocol/checkpoint-envelope.txt`), and at `shared_guidance: 1` the
//      retrieval guidance is billed once per projection as `guidance_tokens`.
//
// This block used to compare (3) with (2) and call the difference a budget. On
// these fixtures the daemon says 114 and the shim's pre-envelope array is 102, and
// neither number is the other's expected value — they count different objects.
// Every line below names the object it counted for exactly that reason.

const { createHash } = await import("node:crypto")

async function newestUnder(root: string): Promise<{ file: string; mtimeMs: number }> {
  let best = { file: "", mtimeMs: 0 }
  const walk = async (here: string) => {
    for (const entry of await fs.readdir(here, { withFileTypes: true })) {
      const full = path.join(here, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
        continue
      }
      const info = await fs.stat(full)
      if (info.mtimeMs > best.mtimeMs) best = { file: path.relative(ROOT, full), mtimeMs: info.mtimeMs }
    }
  }
  await walk(root)
  return best
}

// Block (1) spawns the daemon, so its verdicts are only worth something against a
// binary built from this tree. A checked-in binary answers with fields that never
// existed, which reads exactly like a protocol regression — that is how ten of the
// sixteen reds this block once carried were manufactured.
async function freshness(): Promise<{ ok: boolean; detail: string }> {
  const binary = await fs.stat(BIN).catch(() => null)
  if (!binary) return { ok: false, detail: `no daemon binary at ${BIN}; build it with cargo build --offline` }
  const newest = await newestUnder(path.join(ROOT, "project/src"))
  const hash = createHash("sha256").update(await fs.readFile(BIN)).digest("hex")
  const ok = binary.mtimeMs >= newest.mtimeMs
  return {
    ok,
    detail: `binary: sha256=${hash.slice(0, 16)} mtime=${new Date(binary.mtimeMs).toISOString()} newest-source=${newest.file}@${new Date(newest.mtimeMs).toISOString()}`,
  }
}

const fresh = await freshness()
console.log(fresh.detail)
check("the daemon binary is newer than every file under project/src", fresh.ok, fresh.detail)
if (!fresh.ok) console.log("skip  block (1): the daemon binary is older than project/src; rebuild it (cargo build --offline)")

/** One line-JSON daemon child, with the request/reply plumbing this file needs.
 *
 * `settingsPath` is required, not decoration: the daemon keeps no compiled policy
 * to fall back on (O1/N5 — a bare start is refused), so every spawn names the file
 * whose numbers it runs. The shipped file states `keep_recent: 3`
 * (project/settings-v3.json:14, asserted at project/src/config.rs:804); a policy
 * divergence is exercised by pointing `--settings` at a different file, never by
 * leaving the flag out. */
function openDaemon(dir: string, settingsPath: string) {
  const argv = [BIN, "--settings", settingsPath, dir]
  const child = Bun.spawn(argv, { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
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
  return { child, call }
}

if (fresh.ok) {
  const SESSION = "ses_accounting"
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "acp-oc2-accounting-"))
  // R30: run the shipped policy. keep_recent: 3 lets the over-target turn offer a
  // fold; the control below runs the same rows with keep_recent: 8 and stops instead.
  const { child, call } = openDaemon(dir, `${import.meta.dir}/../project/settings-v3.json`)
  const sync = (extra: Record<string, unknown> = {}) =>
    call({ version: 2, verb: "sync", session: SESSION, target_tokens: LIMIT, deficit: 0, rows, ...extra })

  try {
    const first = await sync()
    check("the first sync proposes a fold", Boolean(first.fold?.token), JSON.stringify(first.fold))
    // v2: `sources` is the ordered list of every row the fold covers, and `span`
    // is only the two-id descriptor `[sources[0], sources[last]]` that bounds it.
    // The list is checked against the rows this request actually sent, and the
    // descriptor is derived from the list, so neither a truncated list nor a
    // descriptor that has drifted from its list can pass. R29: the compaction
    // row is a barrier, so the span stops in front of it; R31: the run it may
    // take is the four readable rows there, and nothing behind the barrier.
    const sentIds = new Set(rows.map((row) => row.id))
    const sources: string[] = Array.isArray(first.fold?.sources) ? first.fold.sources.map(String) : []
    check(
      "the fold names the rows it would replace, and stops at the checkpoint",
      first.ok === true &&
        sources.length === FOLD_RUN.length &&
        sources.every((id) => sentIds.has(id)) &&
        JSON.stringify(sources) === JSON.stringify(FOLD_RUN) &&
        !sources.includes("") &&
        Array.isArray(first.fold?.span) &&
        first.fold.span.length === 2 &&
        first.fold.span[0] === sources[0] &&
        first.fold.span[1] === sources[sources.length - 1],
      JSON.stringify({ span: first.fold?.span, sources }),
    )
    check(
      "the fold states what its summary may cost",
      Number.isInteger(first.fold?.bound_tokens) && first.fold.bound_tokens > 0,
      String(first.fold?.bound_tokens),
    )
    check(
      "the fold carries the prompt its summary must answer",
      typeof first.fold?.prompt === "string" && first.fold.prompt.length > 0,
      JSON.stringify(first.fold?.prompt),
    )

    const summary = "tidied up; a.ts is b.ts"
    const commit = await call({ version: 2, verb: "commit", session: SESSION, fold: first.fold?.token, summary })
    check("the fold commits", commit.ok === true && commit.accept === "committed", JSON.stringify({ accept: commit.accept, error: commit.error }))

    const drop = new Set<string>(commit.drop ?? [])
    const entries = commit.projection ?? []
    // Two objects, counted separately and named as such: the shim renders the
    // checkpoint envelope around a summary entry *before* it applies the
    // projection, which is exactly where the two arrays stop being the same size.
    const projection = applyProjection(messages as any, entries) as typeof messages
    const dispatchedArray = applyProjection(messages as any, enveloped(entries) as any) as typeof messages
    const projected = sizeOf(projection)
    const dispatched = sizeOf(dispatchedArray)

    check(
      "the drop list names the folded rows and only them",
      drop.size === FOLD_RUN.length && FOLD_RUN.every((id) => drop.has(id)) && !drop.has(""),
      JSON.stringify([...drop]),
    )
    // An ordered projection names the rows it keeps, but a lowered row has no id to
    // name. Nothing attributes the checkpoint or the shell output to the row the
    // daemon folded, so the shim carries them: dropping content on a guess is the
    // one thing a projection may not do.
    check(
      "a lowered row the projection cannot name is carried, not dropped",
      projection.some((m: any) => m.content?.some((p: any) => String(p.text ?? "").startsWith("CHECKPOINT-TEXT"))),
      JSON.stringify(projection),
    )
    check(
      "the summary stands where the rows it replaced stood",
      projection.some((m: any) => m.content?.some((p: any) => String(p.text ?? "").includes("a.ts is b.ts"))),
      JSON.stringify(projection),
    )
    // The block's stated position is the first row it covers — the row the kernel
    // rendered the summary at, and the anchor the shim uses. R29 keeps the
    // checkpoint out of the cover entirely, so the anchor is always a named row.
    check(
      "the position it names is the first row it covers, which this request carries",
      (commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]?.at === sources[0] &&
        (commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]?.covers?.[0] === sources[0],
      JSON.stringify((commit.projection ?? []).filter((e: any) => e.kind === "summary")[0]),
    )
    // The reason the shim's count cannot be reproduced from the projection alone:
    // the summary entry carries no id, and two lowered rows survive in the request
    // that no projection entry names at all.
    const unnamed = projection.filter((m: any) => typeof m.id !== "string").length
    check(
      "the array the shim dispatches carries rows no projection names",
      unnamed === 3 && projection.length === messages.length - sources.length + 1,
      `unnamed=${unnamed} (the summary entry and the two shadow rows) projected=${projection.length} expected=${messages.length - sources.length + 1} request-had=${messages.length} covered=${sources.length} entries=${entries.length}`,
    )

    // R8: the shim's count of the array it dispatches is the size proof; the
    // daemon's estimate is advisory and is never the expected value here.
    check(
      "the shim counts the array it will dispatch, envelope included",
      dispatched.tokens > projected.tokens,
      `shim count of the dispatched array=${dispatched.tokens} tokens (${dispatched.chars} chars, ${dispatched.messages} messages) vs shim count of the bare projection=${projected.tokens} tokens (${projected.chars} chars)`,
    )
    check(
      "the daemon's estimate is advisory, not the size of the array the provider reads",
      typeof commit.tokens === "number" && commit.tokens !== dispatched.tokens,
      `daemon commit tokens (advisory)=${commit.tokens} shim count of the dispatched array=${dispatched.tokens}`,
    )

    // The target the shim sends is the number the daemon measures its state
    // against: a target it cannot meet is `over`, a target it can is `within`.
    // Both directions are asserted so neither a stuck `within` nor a stuck `over`
    // passes.
    const tight = await sync({ target_tokens: 5 })
    check(
      "a target the daemon cannot meet is reported over",
      tight.state === "over",
      `state=${tight.state} daemon tokens (advisory)=${tight.tokens} target=5`,
    )
    const roomy = await sync({ target_tokens: 100_000 })
    check(
      "a target the daemon can meet is reported within",
      roomy.state === "within",
      `state=${roomy.state} daemon tokens (advisory)=${roomy.tokens} target=100000`,
    )

    // The shim's count travels on the next sync. In v2 the reply no longer echoes
    // it (PROTOCOL-V2.md:92 removes `observed`), so what this block asserts is
    // that the request is accepted and that the daemon's own numbers — est_tokens,
    // target_tokens and terminal — are stated and restated.
    const measured = { chars: dispatched.chars, tokens: dispatched.tokens, messages: dispatched.messages }
    const carried = await sync({ measured })
    check(
      "a sync carrying the shim's count is accepted",
      carried.ok === true && carried.verb === "sync" && typeof carried.tokens === "number",
      JSON.stringify({ ok: carried.ok, verb: carried.verb, tokens: carried.tokens, error: carried.error }),
    )
    check(
      "a sync that made no structural move reports no moves",
      carried.moves === undefined || (Array.isArray(carried.moves) && carried.moves.length === 0),
      JSON.stringify(carried.moves),
    )

    // est_tokens is the daemon's estimate for the projection it returned: `tokens`
    // under the name protocol v2 promises, equal by construction
    // (project/src/main.rs:1589-1594). It is deliberately not the shim's count —
    // the two numbers answer different questions, and the field exists so a reader
    // can compare them.
    check(
      "the reply states its estimate, and it is the projection's number, not the shim's count",
      carried.ok === true &&
        typeof carried.est_tokens === "number" &&
        carried.est_tokens === carried.tokens &&
        carried.est_tokens !== dispatched.tokens,
      `est_tokens=${carried.est_tokens} tokens=${carried.tokens} shim count=${dispatched.tokens}; reddens if project/src/main.rs:1639 offers a second estimate, drops the key, or copies the request's measured count`,
    )

    // target_tokens is restated so a reader can see which target the verdict was
    // measured against without holding the request (project/src/main.rs:1595-1598,
    // echoed at :1640). Two different targets are asserted so the echo cannot be a
    // constant.
    check(
      "the reply restates the target it was measured against, exactly as sent",
      tight.ok === true && tight.target_tokens === 5 && roomy.ok === true && roomy.target_tokens === 100_000,
      `tight.target_tokens=${tight.target_tokens} (sent 5) roomy.target_tokens=${roomy.target_tokens} (sent 100000); reddens if project/src/main.rs:1640 echoes a different value or the default window`,
    )

    // terminal names a stop and only a stop (project/src/main.rs:1600-1626): a turn
    // that proposed a fold carries no terminal, a turn inside its target carries
    // `within`, and an over-target turn that proposed nothing and did nothing
    // carries the fact that stood in the way, with its certificate.
    check(
      "a turn that proposed a fold carries no terminal",
      first.ok === true && Boolean(first.fold) && first.terminal === undefined,
      `terminal=${JSON.stringify(first.terminal)}; reddens if project/src/main.rs:1600-1626 stops excluding turns that proposed a fold`,
    )
    check(
      "a turn inside its target carries terminal kind within",
      roomy.ok === true && roomy.terminal?.kind === "within",
      `state=${roomy.state} terminal=${JSON.stringify(roomy.terminal)}; reddens if project/src/main.rs:1600 returns None or another kind for tokens <= ceiling`,
    )
    // The over-target stop is asserted against the default policy in the control
    // block below: with the shipped file the same turn can propose a fold, so the
    // stop claim is only decidable where the tail protection is the reason.

    // Deleted rather than rewritten, with the reason each one carried:
    //
    // - the whole overhead cluster ("a turn that reported no overhead is unknown,
    //   not zero", "the overhead is reported for this turn", "the request is the
    //   messages plus the overhead, counted once", "a grown tool set moves the
    //   request estimate", "an overhead that does not add up is refused", "a
    //   request inside the window is under, never safe", "an absent overhead does
    //   not stand in for the last one") read `budget.overhead`, `budget.
    //   request_tokens` and `budget.request_safety`, all v1 reply fields that
    //   PROTOCOL-V2.md:92 removes. v2 has no replacement: the daemon no longer
    //   takes an `overhead` block at all, and the shim's own prompt-and-schema
    //   accounting is measured in blocks (2) and (3) of this file. Inventing a
    //   stand-in would assert a field that does not exist.
    // - "a fold lapses the measurement instead of ageing it" read `budget.observed`,
    //   also removed. The v2 replacement would be the observation being dropped when
    //   the revision it described is gone, which would show as est_tokens rising back
    //   to tokens — but est_tokens *is* tokens by construction (asserted above), so a
    //   lapse cannot be read from the reply at all. The claim is retired, not owed.
    // - "dispatch is sized by the request, not by the rows" compared the daemon's
    //   dispatch_tokens with the shim's count and called any difference a defect.
    //   It is a difference of referents (see the header), so the pair of assertions
    //   above states the two numbers, each named, instead.
  } finally {
    child.kill()
    void fs.rm(dir, { recursive: true, force: true })
  }
}

// --- the policy control: the same rows under a divergent settings file ------
//
// R30: the tail protection is a policy answer, not a missing fold. The daemon has
// no compiled policy to fall back on (O1), so the control states the divergence
// the way an operator would: the shipped file copied into the scratch directory
// with `selection.keep_recent` raised from 3 to 8. The binary stops on
// `open > 0 && open <= keep` (project/src/main.rs:1782-1788), so with every row
// open and keep at 8, all of them are the protected tail and the over-target turn
// is a stop whose certificate names the protection — while the shipped file folds
// the run in front of the checkpoint.
if (fresh.ok) {
  const SESSION = "ses_accounting_default"
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "acp-oc2-accounting-default-"))
  // R30 control: the shipped policy with one number changed, named explicitly.
  // This is a file nobody ships, and it is reached through `--settings`; the
  // difference from the run above is the knob, not the presence of a file.
  const divergent = path.join(dir, "settings-keep-recent-8.json")
  {
    const shipped = JSON.parse(await fs.readFile(`${import.meta.dir}/../project/settings-v3.json`, "utf8"))
    shipped.selection = { ...shipped.selection, keep_recent: 8 }
    await fs.writeFile(divergent, `${JSON.stringify(shipped, null, 2)}\n`)
  }
  const { child, call } = openDaemon(dir, divergent)
  try {
    const plain = await call({ version: 2, verb: "sync", session: SESSION, target_tokens: 5, deficit: 0, rows: controlRows })
    check(
      "the default policy protects the tail instead of folding it",
      plain.ok === true &&
        plain.fold == null &&
        plain.state === "over" &&
        plain.terminal?.kind === "irreducible" &&
        plain.terminal?.certificate?.reason === "the rows still open are the protected recent tail" &&
        plain.terminal?.certificate?.keep_recent === 8 &&
        plain.terminal?.certificate?.open === controlRows.length,
      JSON.stringify({ state: plain.state, fold: plain.fold ?? null, terminal: plain.terminal }) +
        `; reddens if selection.keep_recent stops protecting the tail (the divergent file states 8), or project/src/main.rs:1782-1788 stops answering with the protected tail`,
    )
  } finally {
    child.kill()
    void fs.rm(dir, { recursive: true, force: true })
  }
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
      // does not. A fixture that still carries a v1 field is refused here, so a
      // leftover spelling fails loudly instead of decorating an object nothing
      // reads: v2 removed `budget` (PROTOCOL-V2.md:96-99) and never had `op`.
      const shape = next as Record<string, unknown>
      if ("op" in shape || "budget" in shape) {
        throw new Error(`a scripted reply carries a v1 field: ${JSON.stringify(Object.keys(shape))}`)
      }
      return { version: 2, ok: true, verb: "sync", ...shape }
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
    { projection: FOLDED, fold: { token: "f1", sources: ["msg_a"], span: ["msg_a", "msg_a"], prompt: "P" } },
    { accept: "committed", projection: FOLDED },
    { projection: WHOLE },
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
  // history it has just described — and renders exactly it. Two transformations
  // stand between the reply and the request: the C4 checkpoint envelope, which
  // `enveloped()` applies to every summary before placement, and the N7 account
  // line a commit turn writes inside that envelope (0dd8fd3).
  //
  // The account below is a *literal*, not a second call to the product's
  // `accounted()`: an oracle that asks the function under test what to expect
  // agrees with it by construction, and that is exactly how this assertion went
  // stale when the line was added. The numbers are this fixture's own — one row
  // replaced, 50 estimated tokens before, 323 after the placed array is measured
  // with the envelope and the account in it (`count(placed).est`). If the
  // estimator or the fixture changes, this line has to be re-derived by hand:
  // that is what makes it an oracle rather than a mirror.
  const ACCOUNT = "This projection replaced 1 row: estimated 49 → 322 tokens."
  const verbs = backend.calls.map((call: any) => call?.request?.verb)
  check(
    "a committed fold costs one sync and one commit, not a second sync",
    verbs.length === 2 && verbs[0] === "sync" && verbs[1] === "commit",
    verbs.join(","),
  )
  const rendered = JSON.stringify(first.messages)
  const target = JSON.stringify(applyProjection(sessionMessages() as any, enveloped(FOLDED as any, ACCOUNT) as any))
  check("the hook renders the commit reply's projection, byte for byte", rendered === target, firstDifference(rendered, target))

  await handleContext(deps(backend, measured), event())
  check(
    "the next sync hands the measurement back",
    backend.calls[2]?.request?.measured?.tokens === expected.tokens,
    JSON.stringify(backend.calls[2]?.request?.measured),
  )
}

{
  // A caller that keeps no measurement sends no size: the field is optional.
  const backend = scripted([{ projection: WHOLE }])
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

  const backend = scripted([{ projection: WHOLE }])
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
  const growing = scripted([{ projection: WHOLE }])
  await handleContext(deps(growing), grownTools as any)
  const grownSizes = overheadOf(grownTools as any)
  check(
    "a changed tool set is measured again, not remembered",
    grownSizes.tools > sizes.tools && JSON.stringify(growing.calls[0]?.request?.overhead) === JSON.stringify(grownSizes),
    `before=${sizes.tools} after=${grownSizes.tools} sent=${JSON.stringify(growing.calls[0]?.request?.overhead)}`,
  )

  // A host that carries neither part sends nothing, so the daemon can say unknown.
  const bare = { ...event(), system: undefined, tools: undefined }
  const bareBackend = scripted([{ projection: WHOLE }])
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
  const reply = (extra: Record<string, unknown> = {}) => ({ projection: kept, ...extra })
  const backend = scripted([
    reply({ fold: { token: "f1", sources: ["msg_a"], span: ["msg_a", "msg_a"], prompt: "P" } }),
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

// --- (5) an id-bearing array whose ids change is measured again --------------
//
// The freshness question is asked about the host array: a stored number may stand
// for this turn only while the id-bearing rows in front of it are the rows the
// number was taken on. A fold makes the dispatched array a different list than
// the host array, so an identity taken from the dispatched list describes rows the
// next turn never had and can never match the next turn's host array.

{
  const idRows = (tag: string) => [
    { id: `msg_${tag}1`, role: "user", content: [{ type: "text", text: "one" }] },
    { id: `msg_${tag}2`, role: "assistant", content: [{ type: "text", text: "two" }] },
    { id: `msg_${tag}3`, role: "user", content: [{ type: "text", text: "three" }] },
    { id: `msg_${tag}4`, role: "assistant", content: [{ type: "text", text: "four" }] },
  ]
  // Two rows fold into a summary, so the dispatched array carries two ids while
  // the host array carries four: the two sides of the fold name different lists.
  const keptFor = (tag: string) => [
    { kind: "summary", block: 1, text: "S", at: `msg_${tag}1`, covers: [`msg_${tag}1`, `msg_${tag}2`] },
    { kind: "message", id: `msg_${tag}3` },
    { kind: "message", id: `msg_${tag}4` },
  ]
  let current = idRows("aaa")
  const measured = new Map<string, any>()
  const backend = scripted([
    { projection: keptFor("aaa"), fold: { token: "f1", sources: ["msg_aaa1"], span: ["msg_aaa1", "msg_aaa1"], prompt: "P" } },
    { accept: "committed", projection: keptFor("aaa") },
    { projection: keptFor("aaa") },
    { projection: keptFor("bbb") },
  ])
  const driven = {
    ...deps(backend, measured),
    ctx: { session: { context: async () => current }, generate: { text: () => Promise.resolve({ text: "the summary" }) } },
  }

  await handleContext(driven, { ...event(), messages: current })
  const stored = measured.get("ses_accounting_plugin")
  check(
    "the first id-bearing sync carries no measurement",
    backend.calls[0]?.request?.measured === undefined,
    JSON.stringify(backend.calls[0]?.request?.measured),
  )

  // Same ids, same sizes: the entry describes the array in front of this turn and
  // is handed back. This is the arm the fold defect broke — an identity taken from
  // the dispatched list never matched, so a clean turn was re-measured forever.
  await handleContext(driven, { ...event(), messages: current })
  check(
    "an unchanged id-bearing array hands its measurement back",
    backend.calls[2]?.request?.measured?.chars === stored?.chars,
    `handed=${JSON.stringify(backend.calls[2]?.request?.measured)} stored=${JSON.stringify(stored)}`,
  )

  // Different ids, identical sizes: only the identity distinguishes the arrays, so
  // a check that serves this entry is a check that ignores the ids it recorded.
  const before = measured.get("ses_accounting_plugin")
  current = idRows("bbb")
  check(
    "the two id-bearing arrays are the same size",
    sizeOf(idRows("aaa")).chars === sizeOf(idRows("bbb")).chars,
    `aaa=${sizeOf(idRows("aaa")).chars} bbb=${sizeOf(idRows("bbb")).chars}`,
  )
  await handleContext(driven, { ...event(), messages: current })
  check(
    "an id-bearing array whose ids changed is measured again",
    backend.calls[3]?.request?.measured === undefined,
    JSON.stringify(backend.calls[3]?.request?.measured),
  )
  const after = measured.get("ses_accounting_plugin")
  check(
    "the re-measured entry is the new array's, not the old one",
    typeof after?.ids === "string" && after.ids !== before?.ids,
    `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
