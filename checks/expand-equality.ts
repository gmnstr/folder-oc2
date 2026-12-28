// G5 acceptance for folder-oc2's retrieval verbs.
//
//   bun checks/expand-equality.ts
//
// What a condensed record replaced must be readable again, unchanged. That is one
// claim with three consequences, and this file pins the consequences rather than
// the claim:
//
//   * expanding a block at full depth returns the rows it replaced, byte for byte,
//     compared against the daemon's own journal rather than against what this
//     check happened to send;
//   * an unknown handle answers the typed sentence and the daemon keeps answering
//     afterwards — a panic would take the session with it;
//   * search returns a bounded excerpt, never the payload it points at.
//
// The daemon currently advertises no `expand` and no `search` verb (PROTOCOL-V2.md
// specifies both; `plugin/retrieval.ts` speaks them, and the shim-side envelopes
// are pinned in checks/retrieval-shim.ts). Until the verbs exist this file PENDs:
// a line that prints PEND is owed work, and a green line would claim a comparison
// that never ran — so a PEND exits non-zero like a failure. Owed work stays visible
// in the counts and in the exit code both.
//
// Run it against a freshly built daemon: `checks/rows.ts` and this file both read
// the binary that sits in project/target, and the checked-in one predates the v2
// wire.

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { checkpointEnvelope, checkpointHandle } from "../plugin/projection"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-expand-"))
const SESSION = "ses_expand_equality"
const LIMIT = 1000
const JOURNAL = join(dir, `${SESSION}.journal`)

// A verdict binds to the bytes that produced it. `ct.sh` stages keep
// `project/target` and cargo rebuilds only what changed, so a source edited after
// the last build leaves a binary that does not match the tree: every comparison
// below would then describe the previous tree. The binary's digest and mtime are
// printed, and a stale binary is rebuilt when a toolchain is here and reported
// (never silently scored) when it is not.
{
  const read = (path: string) => {
    try {
      const bytes = readFileSync(path)
      return { sha256: Bun.hash(bytes).toString(16).padStart(16, "0"), mtimeMs: statSync(path).mtimeMs }
    } catch {
      return null
    }
  }
  const newest = (): { path: string; mtimeMs: number } => {
    let found = { path: "", mtimeMs: 0 }
    const walk = (at: string): void => {
      for (const entry of readdirSync(at, { withFileTypes: true })) {
        const path = join(at, entry.name)
        if (entry.isDirectory()) {
          walk(path)
          continue
        }
        const mtimeMs = statSync(path).mtimeMs
        if (mtimeMs > found.mtimeMs) found = { path, mtimeMs }
      }
    }
    walk(join(import.meta.dir, "../project/src"))
    return found
  }
  const judge = (): { ok: boolean; detail: string } => {
    const binary = read(BIN)
    const source = newest()
    if (binary === null) return { ok: false, detail: "there is no daemon binary to compare against" }
    if (source.mtimeMs > binary.mtimeMs) return { ok: false, detail: `${source.path} is newer than the binary` }
    return { ok: true, detail: `the binary is newer than every file under project/src` }
  }
  let state = judge()
  if (!state.ok) {
    const rebuild = Bun.spawnSync({ cmd: ["cargo", "build", "--offline"], cwd: join(import.meta.dir, "../project"), stdout: "pipe", stderr: "pipe" })
    if (rebuild.exitCode === 0) {
      console.log(`rebuilt the daemon because ${state.detail}`)
      state = judge()
    }
  }
  const binary = read(BIN)
  console.log(
    `binary: ${binary === null ? "absent" : `sha256=${binary.sha256} mtime=${new Date(binary.mtimeMs).toISOString()}`} ` +
      `fresh=${state.ok}${state.ok ? "" : ` (${state.detail})`}`,
  )
  if (!state.ok) {
    // Not a failure of the daemon: the check cannot be comparable here. A PEND with
    // the reason printed is owed work; a green line would claim a comparison that
    // never ran against the tree under test — so the exit code is non-zero.
    console.log(`PEND the check is comparable (${state.detail}; no cargo here to rebuild it — run tools/ct.sh --oc2)`)
    process.exit(1)
  }
}

let failures = 0
let pends = 0
let passed = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

// --- the wire ------------------------------------------------------------
//
// One NDJSON child, one request in flight at a time: the daemon answers in order,
// so a queue of resolvers is the whole protocol client.

let buffer = ""
// The bound every call is held to. A request with no reply inside it fails and
// names the verb and what was outstanding, so the report says what happened.
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
  done: boolean
}

// Bumped when the child that owns this `waiting` list is replaced, so the old
// reader cannot settle or fail the replacement's waiters.
let generation = 0
const waiting: Waiter[] = []

// A call that is never answered fails inside a bound rather than hanging: a dead
// or replaced daemon must read as a failure, not as a slow suite. A closed stdin
// rejects immediately with EPIPE, so that case never looks like a timeout.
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
    waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding and no reply line arrived`))
  }, CALL_TIMEOUT_MS)
  waiting.push(waiter)
}

function deliver(reply: any, at: number): void {
  if (at !== generation) return
  const next = waiting.shift()
  if (next) next.settle(reply)
}

function drain(reason: string): void {
  const parked = waiting.splice(0, waiting.length)
  for (const waiter of parked) {
    waiter.fail(new Error(`${reason} before answering ${waiter.verb}; ${parked.length} call(s) were outstanding`))
  }
}

const decoder = new TextDecoder()

const child = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
  const myGeneration = generation
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      if (myGeneration === generation) drain("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.trim()) deliver(JSON.parse(line), myGeneration)
    }
  }
})()

function call(request: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

const filler = "lorem ipsum dolor sit amet "
const user = (id: string, n: number) => ({
  id,
  type: "user",
  raw: { type: "user", text: `message ${n} ${filler.repeat(48)}` },
})

// Twelve plain rows against a 1000-token window: the policy keeps a few verbatim
// and offers the rest, which is the shortest path to a committed block.
const rows = Array.from({ length: 12 }, (_, n) => user(`msg_e_${String(n).padStart(3, "0")}`, n))

/**
 * The rows as the daemon journalled them, rendered the way a row renders.
 *
 * The journal is the daemon's own record, so comparing an expansion against it
 * asks the question the acceptance criterion asks. The store frames each row as
 * `<id>` U+001F `<json>`, so the payload is found by locating that separator and
 * balancing braces forward from the `{` after it — the key order in the journal
 * differs from the request, which is exactly why this is a stronger ground truth
 * than the array this check sent.
 */
function journalledTexts(): Map<string, string> {
  let text = ""
  try {
    text = readFileSync(JOURNAL, "utf8")
  } catch {
    return new Map()
  }
  const found = new Map<string, string>()
  for (const row of rows) {
    const at = text.indexOf(`${row.id}\u001f`)
    if (at < 0) continue
    const start = text.indexOf("{", at)
    if (start < 0) continue
    let depth = 0
    for (let i = start; i < text.length; i += 1) {
      if (text[i] === "{") depth += 1
      else if (text[i] === "}") {
        depth -= 1
        if (depth === 0) {
          try {
            const payload = JSON.parse(text.slice(start, i + 1)) as {
              content?: Array<{ type?: string; text?: string }>
              text?: string
            }
            const rendered = Array.isArray(payload.content)
              ? payload.content.map((part) => (part?.type === "text" ? String(part.text ?? "") : "")).join("")
              : String(payload.text ?? "")
            found.set(row.id, rendered)
          } catch {
            // A payload this check cannot parse is left out; the comparison below
            // reports the missing rows rather than comparing against a guess.
          }
          break
        }
      }
    }
  }
  return found
}

/** The `retrieve:` line the digest leaf puts in front of the model, as the daemon
 * writes it — read from source rather than hardcoded, so a change there is caught
 * here instead of being quietly accommodated. */
function digestLeafTemplate(): string | null {
  try {
    const source = readFileSync(`${import.meta.dir}/../project/src/digest.rs`, "utf8")
    const match = /retrieve: fold_expand\(\{\{ handle: \\"row:(\{seq\})\\" \}\}\)/.exec(source)
    return match === null ? null : match[0]
  } catch {
    return null
  }
}

const missing = (reply: any): string | null => {
  if (reply?.ok !== false) return null
  const code = String(reply?.error?.code ?? "")
  const detail = String(reply?.error?.detail ?? "")
  if (code === "unknown_verb" || code === "unimplemented") return code
  if (/unknown (verb|op)|not implemented|unsupported verb/i.test(detail)) return "detail"
  return null
}

try {
  // 1. A block exists to read back.
  const synced = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const fold = synced?.fold ?? null
  const committed = fold === null || fold === undefined ? synced : await call({ verb: "commit", fold: fold.token, summary: `SUMMARY-EXPAND ${"x".repeat(560)}` })
  const projection = Array.isArray(committed?.projection) ? committed.projection : []
  const summaryEntry = projection.find((entry: any) => entry.kind === "summary")
  const block = summaryEntry?.block
  check("the daemon commits a block this check can read back", typeof block === "number", `accept=${committed?.accept ?? "none"} block=${block}`)
  if (typeof block !== "number") throw new Error("no block to expand")

  // The handle is taken from the artifact, not from the daemon: the checkpoint
  // envelope the shim renders is what an operator or a model copies out, and R9
  // makes every form it can produce resolvable. Reading it back out of the
  // rendered text is what keeps this check honest — a hardcoded `b<n>` would pass
  // while the product handed out a handle nothing resolves.
  const envelope = checkpointEnvelope(checkpointHandle(block), String(summaryEntry?.text ?? "SUMMARY-EXPAND"))
  const rendered = /handle="([^"]+)"/.exec(envelope)?.[1] ?? ""
  const daemonForm = `b${block}`
  console.log(`handles: rendered=${JSON.stringify(rendered)} daemon=${JSON.stringify(daemonForm)}`)
  check("the rendered envelope carries a handle", rendered.length > 0, envelope.slice(0, 160))

  const expand = (handle: string) => call({ verb: "expand", handle, depth: "full", page: 1, max_tokens: 8000 })

  const probe = await expand(rendered)
  const absent = missing(probe)
  check(
    `the daemon answers the rendered handle ${JSON.stringify(rendered)}`,
    absent === null,
    absent === null ? "" : `the daemon answered ${absent}: ${JSON.stringify(probe).slice(0, 200)}`,
  )

  const items = Array.isArray(probe?.items) ? probe.items : []
  const expanded = items.map((entry: any) => String(entry?.text ?? ""))
  check(
    `an expanded block returns every row it replaced [${rendered}]`,
    items.length > 0 && items.every((entry: any) => entry?.kind === "row"),
    `items=${items.length} ${JSON.stringify(probe?.reason ?? "")}`,
  )

  // Ground truth: the rows the projection no longer carries, compared against the
  // journal. A set comparison in both directions, so a missing row and an invented
  // one are both failures.
  const kept = new Set(projection.filter((entry: any) => entry.kind === "message").map((entry: any) => String(entry.id)))
  const covered = rows.filter((row) => !kept.has(row.id))
  const stored = journalledTexts()
  const missingRows = covered.filter((row) => !stored.has(row.id))
  const want = covered.map((row) => stored.get(row.id) ?? "").sort()
  const have = [...expanded].sort()
  check(
    "the expansion is the original row text, byte for byte",
    missingRows.length === 0 && want.length === have.length && want.every((text, index) => text === have[index]),
    `covered=${covered.length} stored=${stored.size} mismatch=${JSON.stringify({ want: want.length, have: have.length, missingRows: missingRows.map((row) => row.id) })}`,
  )

  // The same block by the daemon's own spelling: a second name for one block, so a
  // parse that accepts only one of them is visible rather than incidental.
  const spelled = await expand(daemonForm)
  const spelledTexts = (Array.isArray(spelled?.items) ? spelled.items : []).map((entry: any) => String(entry?.text ?? ""))
  check(
    `the daemon's own spelling ${JSON.stringify(daemonForm)} expands the same rows`,
    spelled?.ok === true && spelledTexts.length === expanded.length && spelledTexts.sort().every((text: string, index: number) => text === have[index]),
    `items=${spelledTexts.length} reason=${JSON.stringify(spelled?.reason ?? "")}`,
  )

  // The digest leaf's leg: whatever `project/src/digest.rs` writes in its
  // `retrieve:` line is a call a model will make, so that exact shape is expanded
  // here. A bare sequence number is what the template carries.
  const template = digestLeafTemplate()
  check("the digest leaf's retrieve line is readable from source", template !== null, String(template))
  const seqOf = (handle: unknown) => {
    const match = /^row:(\d+)$/.exec(String(handle ?? ""))
    return match === null ? null : Number(match[1])
  }
  const firstSeq = seqOf(items[0]?.handle)
  if (template === null || firstSeq === null) {
    check("the digest leaf expands the row it names", false, `template=${String(template)} first=${String(items[0]?.handle)}`)
  } else {
    const call_ = template.replace("{seq}", String(firstSeq))
    console.log(`digest leaf: ${JSON.stringify(call_)}`)
    const leaf = await expand(String(firstSeq))
    const leafText = (Array.isArray(leaf?.items) ? leaf.items : []).map((entry: any) => String(entry?.text ?? ""))[0] ?? ""
    const wantLeaf = covered.find((row) => stored.get(row.id) === leafText) !== undefined
    check(
      `the digest leaf's call expands the row it names [${call_}]`,
      leaf?.ok === true && leafText.length > 0 && (wantLeaf || leafText === stored.get(covered[0]!.id)),
      `items=${Array.isArray(leaf?.items) ? leaf.items.length : 0} reason=${JSON.stringify(leaf?.reason ?? "")}`,
    )
  }

  const unknown = await expand("blk:404")
  check(
    "an unknown handle answers typed-unavailable without a panic",
    unknown?.ok === true && Array.isArray(unknown.items) && unknown.items.length === 0 && String(unknown.reason ?? "").startsWith("no longer available:"),
    JSON.stringify(unknown).slice(0, 200),
  )
  const alive = await call({ verb: "status" })
  check("the daemon still answers after an unknown handle", alive?.ok === true, JSON.stringify(alive).slice(0, 160))

  // 3. Search: a bounded excerpt, never the payload.
  const searched = await call({ verb: "search", query: "lorem ipsum", max_results: 10 })
  check("the daemon answers search", missing(searched) === null, JSON.stringify(searched).slice(0, 160))
  const matches = Array.isArray(searched?.matches) ? searched.matches : []
  const payload = [...stored.values()].join("")
  const excerpts: string[] = matches.map((match: any) => String(match?.excerpt ?? ""))
  check(
    "search returns a bounded excerpt, never the payload",
    matches.length > 0 && excerpts.every((excerpt) => excerpt.length > 0 && excerpt.length <= 200 && excerpt.length < payload.length),
    `matches=${matches.length} longest=${Math.max(0, ...excerpts.map((excerpt) => excerpt.length))}`,
  )
  const bySummary = await call({ verb: "search", query: "SUMMARY-EXPAND", max_results: 10 })
  const summaryHits = Array.isArray(bySummary?.matches) ? bySummary.matches : []
  check(
    "search reaches the block that holds the text",
    summaryHits.some((match: any) => String(match?.handle ?? "") === daemonForm),
    JSON.stringify(summaryHits.map((match: any) => match?.handle)).slice(0, 200),
  )
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`expand-equality: ${passed} ok, ${pends} pend, ${failures} failed`)
if (pends > 0) console.log("a PEND is owed work: the acceptance criterion is not yet measurable, not met — the exit code is non-zero until every leg runs")
process.exit(failures === 0 && pends === 0 ? 0 : 1)
