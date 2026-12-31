// Coverage-aware sectioning checks for `folder-oc2d`.
//
// Run: bun checks/section.ts
//
// `FOLDER_OC2D=<path>` runs the same seven cases against another daemon build — the
// baseline `d39970c` artifact of an evidence bundle, for instance — on a host with
// no toolchain. It selects the binary only; the argument vector, the policy file
// and every assertion are unchanged.
//
// A `read` re-sends material the model already has. The daemon answers that with a
// `section` entry: the lines of the row the model has not been shown, plus a
// pointer at the row that carries the rest. This check drives the daemon the way
// the plugin does and materialises every reply through `applyProjection`, so each
// assertion is about the request the provider would receive rather than about an
// internal counter.
//
// The seven cases are the ones SPEC.md § Testing Decisions names: sequential
// overlap is the novel lines plus a valid pointer; an exact repeat is a pointer
// alone; a modified version is sent whole; an earlier turn's entries and digest
// never move; a folded carrier confirms nothing; `fold_expand` still reads the row
// back byte for byte; and the price follows the emitted text while the stored
// history is untouched.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { validateStructure } from "../plugin/admission"
import { applyProjection } from "../plugin/projection"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const session = "ses_section_checks"
const LIMIT = 40_000

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): Promise<void>
}

function start(dir: string): Daemon {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const CALL_TIMEOUT_MS = 10_000

  interface Waiter {
    readonly verb: string
    settle(reply: any): void
    fail(error: Error): void
    done: boolean
  }

  const waiting: Waiter[] = []

  function verbOf(request: unknown): string {
    const wire = request as Record<string, unknown> | null | undefined
    if (typeof wire?.verb === "string") return wire.verb
    if (typeof wire?.op === "string") return wire.op
    return "request"
  }

  function park(verb: string, resolve: (value: any) => void, reject: (error: Error) => void): void {
    const waiter: Waiter = {
      verb,
      done: false,
      settle(reply: any) {
        if (waiter.done) return
        waiter.done = true
        clearTimeout(timer)
        const at = waiting.indexOf(waiter)
        if (at >= 0) waiting.splice(at, 1)
        resolve(reply)
      },
      fail(error: Error) {
        if (waiter.done) return
        waiter.done = true
        clearTimeout(timer)
        const at = waiting.indexOf(waiter)
        if (at >= 0) waiting.splice(at, 1)
        reject(error)
      },
    }
    const timer = setTimeout(() => {
      waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding`))
    }, CALL_TIMEOUT_MS)
    waiting.push(waiter)
  }

  function drain(reason: string): void {
    const parked = waiting.splice(0, waiting.length)
    for (const waiter of parked) waiter.fail(new Error(`${reason} before answering ${waiter.verb}`))
  }

  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        drain("the daemon closed its stdout")
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line.trim()) {
          const next = waiting.shift()
          if (next) next.settle(JSON.parse(line))
        }
      }
    }
  })()

  return {
    call: (request: unknown) =>
      new Promise((resolve, reject) => {
        park(verbOf(request), resolve, reject)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush?.()
      }),
    async kill(): Promise<void> {
      proc.kill()
      await proc.exited
    },
  }
}

// ---------------------------------------------------------------------------
// The fixture: OpenCode's `read` output, in the shape the tool writes it.
//
// The lines are long enough that a pointer is genuinely cheaper than the row —
// the daemon only sends a section when it is strictly shorter, so a fixture of
// short lines would exercise the refusal path instead of the section.

const PATH = "/example/repo/project/src/rows.rs"

function body(version: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const line = index + 1
    return `    let rendered_${line} = compute(version_${version}, row_${line}, ${line * 7}); // ${
      "the daemon renders this row for the model and bills it by its characters "
    }`
  })
}

function outputAt(path: string, lines: string[], offset: number, count: number): string {
  const shown = lines.slice(offset - 1, offset - 1 + count)
  const numbered = shown.map((line, index) => `${offset + index}: ${line}`).join("\n")
  const last = offset + count - 1
  const note =
    last >= lines.length
      ? `(End of file - total ${lines.length} lines)`
      : `(Showing lines ${offset}-${last} of ${lines.length}. Use offset=${last + 1} to continue.)`
  return `<path>${path}</path>\n<type>file</type>\n<content>\n${numbered}\n\n${note}\n</content>`
}

function readAt(id: string, path: string, lines: string[], offset: number, count: number) {
  const text = outputAt(path, lines, offset, count)
  return {
    id,
    type: "assistant",
    raw: {
      type: "assistant",
      content: [
        {
          type: "tool",
          name: "read",
          state: {
            status: "completed",
            input: { path, offset, limit: count },
            content: [{ type: "text", text }],
          },
        },
      ],
    },
  }
}

const read = (id: string, lines: string[], offset: number, count: number) => readAt(id, PATH, lines, offset, count)

let failures = 0
function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const entries = (reply: any, kind: string): any[] => (reply.projection ?? []).filter((entry: any) => entry.kind === kind)
const sections = (reply: any): any[] => entries(reply, "section")
const messages = (reply: any): any[] => entries(reply, "message")

/** What a row says when the provider reads it: the tool output of a read, and the
 * text of anything else. The shim carries a read as the message its tool part
 * rendered, so the row's own output is the material a section replaces. */
function textOf(row: any): string {
  const part = row.raw?.content?.[0]
  return String(part?.state?.content?.[0]?.text ?? row.raw?.text ?? "")
}

/** The text `applyProjection` would actually put in front of the provider. */
function rendered(reply: any, rows: any[]): string {
  const arriving = rows.map((row) => ({ id: row.id, role: "user" as const, content: [{ type: "text", text: textOf(row) }] }))
  const kept = applyProjection(arriving, reply.projection ?? [])
  return kept.map((message: any) => String((message.content?.[0] as any)?.text ?? "")).join("\n")
}

const states = [mkdtempSync(join(tmpdir(), "acp-section-"))]
const daemons = new Map<string, Daemon>()
function open(name: string): Daemon {
  const dir = mkdtempSync(join(tmpdir(), "acp-section-"))
  states.push(dir)
  const daemon = start(dir)
  daemons.set(name, daemon)
  return daemon
}

const v1 = body(1, 900)

// 1. Sequential overlap: 1–200, then 150–350, then 300–500.
{
  const daemon = open("overlap")
  const first = read("msg_001", v1, 1, 200)
  const second = read("msg_002", v1, 150, 201)
  const third = read("msg_003", v1, 300, 201)

  const warm = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  check("a first read is sent whole", messages(warm).length === 1 && sections(warm).length === 0, `kind=${warm.projection?.[0]?.kind}`)

  const one = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second] })
  const two = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second, third] })

  const [afterSecond] = sections(one)
  check("a re-read becomes a section", Boolean(afterSecond), `sections=${sections(one).length}`)
  check(
    "the section replaces exactly its own row",
    afterSecond?.covers?.length === 1 && afterSecond.covers[0] === afterSecond.at,
    `at=${String(afterSecond?.at)} covers=${JSON.stringify(afterSecond?.covers)}`,
  )
  check(
    "the novel lines are the ones not yet shown (201–350)",
    typeof afterSecond?.text === "string" && afterSecond.text.includes("row_201") && afterSecond.text.includes("row_350") && !afterSecond.text.includes("row_200"),
    `text=${(afterSecond?.text ?? "").slice(0, 60)}…`,
  )
  check(
    "the covered lines are named with a handle that reads them back",
    afterSecond?.text?.includes('row:1') && /^row:\d+$/.test(afterSecond?.pointers?.[0]?.handle ?? ""),
    `pointers=${JSON.stringify(afterSecond?.pointers)}`,
  )
  check(
    "the pointer states the range it stands for",
    afterSecond?.pointers?.[0]?.from === 150 && afterSecond?.pointers?.[0]?.to === 200,
    `pointer=${JSON.stringify(afterSecond?.pointers?.[0])}`,
  )

  const afterThird = sections(two)[1]
  check("the third read is a section too", Boolean(afterThird), `sections=${sections(two).length}`)
  check(
    "its novel lines are 351–500",
    typeof afterThird?.text === "string" && afterThird.text.includes("row_351") && afterThird.text.includes("row_500") && !afterThird.text.includes("row_350"),
    `text=${(afterThird?.text ?? "").slice(0, 60)}…`,
  )
  check(
    "and its pointer names the row that carried 300–350",
    afterThird?.pointers?.[0]?.from === 300 && afterThird?.pointers?.[0]?.to === 350,
    `pointer=${JSON.stringify(afterThird?.pointers?.[0])}`,
  )
  check(
    "the section is what the provider receives in place of the row",
    rendered(two, [first, second, third]).includes("row_351") &&
      rendered(two, [first, second, third]).split("row_350").length === 2 &&
      messages(two).length === 1 &&
      sections(two).length === 2,
    `messages=${messages(two).length} sections=${sections(two).length} copies=${rendered(two, [first, second, third]).split("row_350").length - 1}`,
  )
}

// 2. An exact repeat is the pointer alone.
{
  const daemon = open("repeat")
  const first = read("msg_001", v1, 1, 200)
  const again = read("msg_002", v1, 1, 200)
  await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  const reply = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, again] })
  const [section] = sections(reply)
  check("an exact repeat is a section", Boolean(section), `sections=${sections(reply).length}`)
  check(
    "it carries no line of the file",
    typeof section?.text === "string" && !section.text.includes("compute(") && !section.text.includes("row_1 "),
    `text=${section?.text}`,
  )
  check(
    "it points at the whole range instead",
    section?.pointers?.length === 1 && section.pointers[0].from === 1 && section.pointers[0].to === 200,
    `pointers=${JSON.stringify(section?.pointers)}`,
  )
  check(
    "the row it replaces is not sent, so the repeat adds nothing",
    messages(reply).length === 1 &&
      rendered(reply, [first, again]).split(PATH).length === 3 &&
      rendered(reply, [first, again]).split("row_150").length === 2,
    `messages=${messages(reply).length} paths=${rendered(reply, [first, again]).split(PATH).length - 1}`,
  )
}

// 3. A modified version is sent whole: a new hash is not the old coverage.
{
  const daemon = open("modified")
  const first = read("msg_001", v1, 1, 200)
  const v2 = body(2, 900)
  const changed = read("msg_002", v2, 1, 200)
  await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  const reply = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, changed] })
  check("a modified version is not sectioned", sections(reply).length === 0, `sections=${sections(reply).length}`)
  const text = rendered(reply, [first, changed])
  check("it is sent with its own lines", text.includes("version_2") && text.includes("row_200"), `${text.length} chars`)
}

// 4. An earlier turn is frozen: its entries and its digest never move.
{
  const daemon = open("stable")
  const first = read("msg_001", v1, 1, 200)
  const second = read("msg_002", v1, 150, 201)
  const third = read("msg_003", v1, 300, 201)
  const one = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  const two = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second] })
  const three = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second, third] })
  const again = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second, third] })

  check(
    "the earlier turn's entries are byte-identical in the later projection",
    JSON.stringify(two.projection.slice(0, one.projection.length)) === JSON.stringify(one.projection),
  )
  check(
    "and again one turn later",
    JSON.stringify(three.projection.slice(0, two.projection.length)) === JSON.stringify(two.projection),
  )
  check(
    "re-sending the same rows reproduces the same projection and digest",
    again.projection_digest === three.projection_digest && JSON.stringify(again.projection) === JSON.stringify(three.projection),
    `${String(three.projection_digest)} vs ${String(again.projection_digest)}`,
  )
  check(
    "the digest names the section as it was delivered",
    sections(three).length === 2 && typeof three.projection_digest === "string" && three.projection_digest.length === 64,
  )
}

// 5. Residency: a folded carrier confirms nothing, so the row is sent again whole.
{
  const daemon = open("residency")
  const first = read("msg_001", v1, 1, 200)
  const second = read("msg_002", v1, 150, 201)
  // The policy keeps the last three rows and will not cover fewer than two, so a
  // fold over the first read needs two heavy rows ahead of a recent tail: three
  // further reads of their own files stand behind it, untouched by coverage.
  const third = readAt("msg_003", `${PATH}.main`, body(1, 900), 1, 200)
  const fourth = readAt("msg_004", `${PATH}.proto`, body(1, 900), 1, 200)
  const fifth = readAt("msg_005", `${PATH}.digest`, body(1, 900), 1, 200)
  const rows = [first, second, third, fourth, fifth]
  const before = await daemon.call({ version: 2, verb: "sync", session, limit: 16_000, rows })
  check(
    "the second read is a section while its carrier is presented",
    sections(before).filter((entry: any) => entry.at === "msg_002").length === 1,
    `sections=${JSON.stringify(sections(before).map((entry: any) => entry.at))}`,
  )

  let folded = before
  let committed = false
  for (let attempt = 0; attempt < 4 && !committed; attempt++) {
    if (!folded.fold) break
    folded = await daemon.call({ version: 2, verb: "commit", session, fold: folded.fold.token, summary: "the first reads, summarised" })
    committed = true
  }
  check(
    "the daemon offers a fold over the first read",
    committed,
    `fold=${JSON.stringify(before.fold ?? null)} est=${before.est_tokens} target=${before.target_tokens} tokens=${before.tokens}`,
  )

  if (committed) {
    const after = await daemon.call({ version: 2, verb: "sync", session, limit: 16_000, rows })
    const summaries = entries(after, "summary")
    check(
      "the summary now covers the row that carried the lines",
      summaries.some((summary: any) => (summary.covers ?? []).includes("msg_001")),
      `covers=${JSON.stringify(summaries.map((summary: any) => summary.covers))}`,
    )
    check(
      "a folded carrier confirms nothing, so the re-read is sent whole",
      sections(after).every((entry: any) => entry.at !== "msg_001") && rendered(after, rows).includes("row_150"),
      `sections=${JSON.stringify(sections(after).map((entry: any) => entry.at))}`,
    )
  }
}

// 6. Recovery: `fold_expand` reads the stored row back, byte for byte, and the
//    projection it interrupted is unchanged.
{
  const daemon = open("recovery")
  const first = read("msg_001", v1, 1, 200)
  const second = read("msg_002", v1, 150, 201)
  await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  const reply = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second] })
  const [section] = sections(reply)
  const handle = section?.pointers?.[0]?.handle ?? "row:1"

  const once = await daemon.call({ version: 2, verb: "expand", session, handle, max_tokens: 40_000 })
  const twice = await daemon.call({ version: 2, verb: "expand", session, handle, max_tokens: 40_000 })
  const text = (once.items ?? []).map((item: any) => item.text ?? "").join("")

  check("the pointer handle names a row", once.items?.length === 1 && once.items[0].kind === "row", JSON.stringify(once).slice(0, 120))
  check("the row it names is read back", text.includes("1: ") && text.includes("200: "), `${text.length} chars`)
  check("and the read is byte-identical twice", JSON.stringify(once) === JSON.stringify(twice))
  const after = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, second] })
  check(
    "expanding changed no projection and no digest",
    after.projection_digest === reply.projection_digest,
    `${String(reply.projection_digest)} vs ${String(after.projection_digest)}`,
  )
}

// 7. Accounting: the price follows the emitted text, and history never moves.
{
  const daemon = open("accounting")
  const first = read("msg_001", v1, 1, 200)
  const repeat = read("msg_002", v1, 1, 200)
  const other = read("msg_002", body(3, 900), 1, 200)

  const warm = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first] })
  const sectioned = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, repeat] })
  const same = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: [first, repeat] })
  check("the repeat is a pointer", sections(sectioned).length === 1 && sections(same).length === 1)
  check(
    "a pointer costs far less than the row it replaces",
    sectioned.tokens - warm.tokens < 200,
    `delta=${sectioned.tokens - warm.tokens} tokens`,
  )
  check("re-sending the same rows adds nothing to the history", same.held.digest === sectioned.held.digest, `${String(sectioned.held.digest)} vs ${String(same.held.digest)}`)

  const control = open("control")
  const plainFirst = read("msg_001", v1, 1, 200)
  const warmControl = await control.call({ version: 2, verb: "sync", session: "ses_section_control", limit: LIMIT, rows: [plainFirst] })
  const whole = await control.call({ version: 2, verb: "sync", session: "ses_section_control", limit: LIMIT, rows: [plainFirst, other] })
  check("a different version is a whole row", sections(whole).length === 0)
  check(
    "and it is billed as the row it is",
    whole.tokens - warmControl.tokens > 5 * (sectioned.tokens - warm.tokens),
    `sectioned=${sectioned.tokens - warm.tokens} whole=${whole.tokens - warmControl.tokens}`,
  )
}

// 8. A read whose result arrived as its own tool row: the daemon sections that
// row, and the section must stand as the tool result — paired with the call
// that is still on the wire — never as a user row beside it. Before the
// tool-aware placement this case stranded the call: admission recorded a
// `host_repaired_unpaired_call` repair and the whole projection was discarded.
{
  const split = open("split-tool")
  const carrier = read("msg_001", v1, 1, 200)
  await split.call({ version: 2, verb: "sync", session: "ses_section_splittool", limit: LIMIT, rows: [carrier] })
  const callRow = {
    id: "msg_002_call",
    type: "assistant",
    raw: {
      type: "assistant",
      content: [
        { type: "tool-call", id: "call_002", name: "read", input: { path: PATH, offset: 150, limit: 201 } },
      ],
    },
  }
  const toolRow = {
    id: "msg_002",
    type: "tool-result",
    raw: {
      type: "tool-result",
      content: [
        {
          type: "tool-result",
          id: "call_002",
          name: "read",
          result: { type: "text", value: outputAt(PATH, v1, 150, 201) },
        },
      ],
    },
  }
  const reply = await split.call({ version: 2, verb: "sync", session: "ses_section_splittool", limit: LIMIT, rows: [carrier, callRow, toolRow] })
  const fired = sections(reply)
  check("the split tool-result row is sectioned at its own id", fired.length === 1 && fired[0].at === "msg_002", JSON.stringify(fired.map((entry: any) => entry.at)))

  // The host's lowering of the same history: the carrier as one completed
  // exchange, the second read split across its call row and its tool row.
  const arriving = [
    {
      id: "msg_001",
      role: "assistant" as const,
      content: [
        { type: "tool-call", id: "call_001", name: "read", input: { path: PATH, offset: 1, limit: 200 } },
        { type: "tool-result", id: "call_001", name: "read", result: { type: "text", value: outputAt(PATH, v1, 1, 200) } },
      ],
    },
    {
      id: "msg_002_call",
      role: "assistant" as const,
      content: [{ type: "tool-call", id: "call_002", name: "read", input: { path: PATH, offset: 150, limit: 201 } }],
    },
    {
      id: "msg_002",
      role: "tool" as const,
      content: [
        { type: "tool-result", id: "call_002", name: "read", result: { type: "text", value: outputAt(PATH, v1, 150, 201) } },
      ],
    },
  ]
  const kept = applyProjection(arriving as any, reply.projection ?? [])
  const resultText = (message: any): string =>
    String(message.content?.find((part: any) => part?.type === "tool-result")?.result?.value ?? "")
  const paired = kept.find((message: any) => message.role === "tool" && resultText(message).includes("<coverage>"))
  check(
    "the section stands as the paired tool result, not a user row",
    paired !== undefined &&
      !kept.some(
        (message: any) => message.role === "user" && String(message.content?.[0]?.text ?? "").includes("<coverage>"),
      ),
  )
  check(
    "the result carries the novel lines and not the covered ones",
    paired !== undefined &&
      resultText(paired).includes("row_201") &&
      resultText(paired).includes("row_350") &&
      !resultText(paired).includes("rendered_200"),
  )
  const callAt = kept.findIndex(
    (message: any) => (message.content ?? []).some((part: any) => part?.type === "tool-call" && part?.id === "call_002"),
  )
  check("the call still precedes its result", callAt >= 0 && paired !== undefined && kept.indexOf(paired) > callAt)
  const structure = validateStructure(kept)
  check(
    "no unpaired call is repaired",
    structure.ok && structure.repairs.length === 0,
    JSON.stringify(structure.repairs),
  )
}

for (const daemon of daemons.values()) await daemon.kill()
for (const dir of states) {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // A check that is already failing should not also fail on cleanup.
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
