// N6 / G5: a record wider than one page is reported as wider than one page.
//
//   bun checks/expand-pages.ts          (needs project/target/debug/folder-oc2d)
//
// The daemon cuts an expansion into pages by the caller's token budget and states
// the cut once on the reply — `{"items": [...], "page": 2, "pages": 3}`. The shim
// used to read paging off the first item, where it never is, and report `1/1` for
// every expansion: in one observed session every record wider than
// `expand_max_tokens` (three pages each) was reported as a single page, and 46 of
// 89 folded rows could not be reached by following what the tool said.
//
// This check is the half that runs against the real daemon, because a stub was
// exactly what made the defect invisible: `checks/retrieval-shim.ts` fed the
// documented per-item shape and stayed green, while `checks/expand-equality.ts`
// never looked at paging at all. It pins three things:
//
//   * the reply states paging at the top level and not on the items;
//   * walking every page the reply names reaches every row exactly once, and the
//     pages concatenate to the byte-exact record a single-page expansion returns;
//   * `expand()` in plugin/retrieval.ts reports the page the reply served and the
//     number of pages it named — not the page that was asked for, and not 1/1.
//
// The page count depends on the budget, so the walk uses a small `max_tokens` to
// force several pages out of a fixture that the shipped 8000-token budget would
// serve in fewer: the contract under test is the reply shape and the walk, not a
// particular fixture's width.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { checkpointEnvelope, checkpointHandle } from "../plugin/projection.ts"
import { expand as shimExpand } from "../plugin/retrieval.ts"

const SESSION = "ses_expand_pages"
const dir = mkdtempSync(join(tmpdir(), "acp-expand-pages-"))
const LIMIT = 1000
const CALL_TIMEOUT_MS = 10_000

let failures = 0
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

// --- the wire: one NDJSON child, one request in flight -------------------
let buffer = ""
const waiting: Array<{ settle(reply: any): void; fail(error: Error): void; done: boolean }> = []

function dead(reason: string): void {
  for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error(reason))
}

// The fixture folds on the first sync, which the shipped policy deliberately does not
// allow: `nudge_growth_tokens` / `min_pressure_benefit_tokens` hold a fold back until the
// session has grown by 8000 tokens, and that gate is (correctly) reported as
// `nudge_declined`. This check is about paging, not about when a fold is due, so it runs a
// purpose-built policy whose gates are one token — stated as an explicit file, never by
// starting the daemon without one (O1/N5).
const shipped = JSON.parse(readFileSync(`${import.meta.dir}/../project/settings-v3.json`, "utf8"))
const tuned = {
  ...shipped,
  nudge_growth_tokens: 1,
  min_growth_floor: 1,
  min_pressure_benefit_tokens: 1,
  tier_nudge_tokens: { t1: 1, t2: 1, t3: 1 },
}
const settingsPath = join(dir, "settings-fold-now.json")
writeFileSync(settingsPath, JSON.stringify(tuned))

const child = Bun.spawn(daemonArgv(dir, [], settingsPath), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
const decoder = new TextDecoder()
void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      dead("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const next = waiting.shift()
      if (next !== undefined) next.settle(JSON.parse(line))
    }
  }
})()

function call(request: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error(`the daemon did not answer ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`))
    }, CALL_TIMEOUT_MS)
    waiting.push({
      settle(reply) {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(reply)
      },
      fail(error) {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(error)
      },
      done: false,
    })
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

const filler = "the page a caller walks is the page the daemon served. "
const row = (id: string, n: number) => ({
  id,
  type: "user",
  raw: { type: "user", text: `note ${n}: ${filler.repeat(12)}` },
})
const rows = Array.from({ length: 24 }, (_, n) => row(`msg_p_${String(n).padStart(3, "0")}`, n))

const texts = (reply: any): string[] =>
  (Array.isArray(reply?.items) ? reply.items : []).map((entry: any) => String(entry?.text ?? ""))

try {
  // 1. Fold enough of the history that one block holds many rows.
  const synced = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const fold = synced?.fold ?? null
  // A commit reply reports that the fold landed, not a projection: the projection is
  // what the next sync answers once the block stands (PROTOCOL-V2, "sync reply").
  const committed =
    fold === null || fold === undefined
      ? synced
      : await call({ verb: "commit", fold: fold.token, summary: `SUMMARY-PAGES ${"y".repeat(200)}` })
  const after = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const projection = Array.isArray(after?.projection) ? after.projection : []
  const summaryEntry = projection.find((entry: any) => entry.kind === "summary")
  const block = summaryEntry?.block
  check(
    "the daemon commits a block wide enough to page",
    typeof block === "number",
    `block=${String(block)} accept=${String(committed?.accept ?? "none")} projection=${projection.length}`,
  )
  if (typeof block !== "number") throw new Error("no block to page through")

  const handle = checkpointHandle(block)
  const envelope = checkpointEnvelope(handle, String(summaryEntry?.text ?? "SUMMARY-PAGES"))
  check("the handle the envelope renders is the one this check walks", envelope.includes(`handle="${handle}"`), handle)

  // 2. The whole record in one page: the ground truth the walk is compared to.
  const whole = await call({ verb: "expand", handle, depth: "full", page: 1, max_tokens: 100_000 })
  const wholeTexts = texts(whole)
  check(
    "the whole record expands into one page when the budget allows",
    whole?.ok === true && Number(whole?.pages) === 1 && wholeTexts.length > 0,
    `items=${wholeTexts.length} page=${String(whole?.page)} pages=${String(whole?.pages)}`,
  )
  check("a record of several rows is needed for this check to mean anything", wholeTexts.length >= 3, `items=${wholeTexts.length}`)

  // 3. Paging is stated once, on the reply.
  const first = await call({ verb: "expand", handle, depth: "full", page: 1, max_tokens: 60 })
  const firstItems = Array.isArray(first?.items) ? first.items : []
  check(
    "the reply states paging at the top level",
    typeof first?.page === "number" && typeof first?.pages === "number",
    `page=${String(first?.page)} pages=${String(first?.pages)}`,
  )
  check(
    "the items carry no paging of their own",
    firstItems.length > 0 && firstItems.every((entry: any) => entry?.page === undefined && entry?.pages === undefined),
    `items=${firstItems.length}`,
  )
  const total = Number(first?.pages ?? 0)
  check("a small budget cuts the record into several pages", Number.isFinite(total) && total > 1, `pages=${String(first?.pages)}`)

  // 4. Walk every page the reply names: each row once, in order, byte for byte.
  const walked: string[] = []
  let wrongPage = ""
  for (let page = 1; page <= total; page += 1) {
    const reply = await call({ verb: "expand", handle, depth: "full", page, max_tokens: 60 })
    if (Number(reply?.page) !== page) wrongPage = `asked for ${page}, the reply served ${String(reply?.page)}`
    if (Number(reply?.pages) !== total) wrongPage = `asked for ${page}, the reply named ${String(reply?.pages)} page(s) where the first named ${total}`
    walked.push(...texts(reply))
  }
  check("every page the reply names serves that page and names the same total", wrongPage === "", wrongPage)
  check(
    "walking the pages reaches every row exactly once, in order",
    walked.length === wholeTexts.length && walked.every((text, index) => text === wholeTexts[index]),
    `walked=${walked.length} whole=${wholeTexts.length}`,
  )

  // 5. A page past the end is clamped, not silently empty.
  const beyond = await call({ verb: "expand", handle, depth: "full", page: total + 5, max_tokens: 60 })
  check(
    "a page past the end is clamped to the last page",
    Number(beyond?.page) === total && texts(beyond).length > 0,
    `page=${String(beyond?.page)} pages=${String(beyond?.pages)} items=${texts(beyond).length}`,
  )

  // 6. The shim reports what the reply said. This is the regression: the shim used
  // to read paging off the first item, where it is never stated, and answer 1/1.
  const target = {
    backend: { call: (request: unknown, timeoutMs: number) => Promise.race([call(request as Record<string, unknown>), new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`timeout ${timeoutMs}`)), timeoutMs))]) },
    session: SESSION,
    timeoutMs: CALL_TIMEOUT_MS,
    // The same budget the walk used: the daemon's default (8000) serves this record in
    // one page, and a one-page reply cannot show whether paging is reported at all.
    maxTokens: 60,
  }
  const shimmed = await shimExpand(target, handle, "full", 2)
  check(
    "the shim reports the page the reply served, not the page it asked for",
    shimmed.ok === true && shimmed.page === 2,
    shimmed.ok ? `page=${shimmed.page} pages=${shimmed.pages}` : JSON.stringify(shimmed).slice(0, 200),
  )
  check(
    "the shim reports the number of pages the reply named",
    shimmed.ok === true && shimmed.pages === total,
    shimmed.ok ? `pages=${shimmed.pages} daemon=${total}` : JSON.stringify(shimmed).slice(0, 200),
  )
  const shimmedThird = await shimExpand(target, handle, "full", 3)
  check(
    "a third page is reported as page three of the same total",
    shimmedThird.ok === true && shimmedThird.page === Math.min(3, total) && shimmedThird.pages === total,
    shimmedThird.ok ? `page=${shimmedThird.page} pages=${shimmedThird.pages}` : JSON.stringify(shimmedThird).slice(0, 200),
  )
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`expand-pages: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
