// N9 / G6: a handle that a merge absorbed says so, and a handle two rungs down
// still answers.
//
//   bun checks/expand-merged-handle.ts     (needs project/target/debug/folder-oc2d)
//
// `expand` follows a `blk:<n>` handle up the provenance chain to the block that
// still covers it, because a retirement is a record change, not a disappearance.
// Two defects lived in that follow, and this check pins both:
//
//   * The hop loop only ever accepted an *active* parent, so a handle whose
//     immediate parent had itself been merged away was reported as
//     "block N has been retired" while an active ancestor still covered every one
//     of its rows. The loop said `for _ in 0..32` but could take one hop: the
//     candidate it found was active by construction, so the second pass broke.
//   * When the follow *did* work, the answer silently widened: the same handle at
//     the same `max_tokens` went from 22 pages to 46 after a merge, and nothing in
//     the reply named the block the rows now came from. A caller walking pages
//     cannot tell a wider record from a record that grew.
//
// The correction answers from the block that covers the handle and says so, once,
// as `served` — only when the answer comes from a different block than the one
// named, because a field on every reply is noise rather than news. The shim turns
// it into a sentence before the page note. Nothing here narrows what the caller
// can reach: every row the named handle's block covered before the merge is still
// served, in order, byte for byte.
//
// What the correction does NOT promise, and this check states rather than implies:
// a page is not a snapshot. Pages are cut from current state on every call, so a
// merge landing between two pages can change both the page count and the block
// that serves the walk — and a caller that reads neither `served` nor `pages`
// cannot tell. The prefix already read stays byte-identical (asserted below); the
// change is announced, never hidden, and never presented as the end of the walk.
// Nor is the follow unbounded in principle: at most 32 hops, each to a strictly
// later block id, so it terminates; a chain deeper than 32 would stop on an
// ancestor that may be inactive and answer "retired". Reaching that needs on the
// order of 2^32 covered rows, so the count is a guard; the direction is what keeps
// the loop honest.
//
// The fixture folds on the first sync, which the shipped policy deliberately does
// not allow (`nudge_growth_tokens` holds a fold back until 8000 tokens of growth),
// so this check runs a purpose-built policy whose gates are one token — stated as
// an explicit file, never by starting the daemon without one (O1/N5).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { expand as shimExpand, registerRetrieval } from "../plugin/retrieval.ts"

const SESSION = "ses_expand_merged_handle"
const dir = mkdtempSync(join(tmpdir(), "acp-expand-merged-"))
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
let buffer = ""
const waiting: Array<{ settle(reply: any): void; fail(error: Error): void }> = []

function dead(reason: string): void {
  for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error(reason))
}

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
    })
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

const filler = "the page a caller walks is the page the daemon served. "
let emitted = 0
function moreRows(count: number) {
  const out: Array<Record<string, unknown>> = []
  for (let index = 0; index < count; index += 1) {
    const id = `msg_m_${String(emitted).padStart(3, "0")}`
    out.push({ id, type: "user", raw: { type: "user", text: `note ${emitted}: ${filler.repeat(12)}` } })
    emitted += 1
  }
  return out
}
let rows = moreRows(24)

const texts = (reply: any): string[] =>
  (Array.isArray(reply?.items) ? reply.items : []).map((entry: any) => String(entry?.text ?? ""))

// A rollup proposal names its children as `b<n>` handles; a leaf fold names rows.
const isRollup = (fold: any) =>
  Array.isArray(fold?.sources) && fold.sources.length > 0 && fold.sources.every((source: string) => /^b\d+$/.test(source))

async function proposal(): Promise<any> {
  const synced = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  return synced?.fold ?? null
}

const SUMMARY = `MERGED ${"y".repeat(160)}`

async function commit(fold: any): Promise<number[]> {
  await call({ verb: "commit", fold: fold.token, summary: SUMMARY })
  const after = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const projection = Array.isArray(after?.projection) ? after.projection : []
  return projection.filter((entry: any) => entry.kind === "summary").map((entry: any) => Number(entry.block))
}

async function expand(handle: string, depth: string | undefined, page: number, budget: number) {
  return call({ verb: "expand", handle, ...(depth === undefined ? {} : { depth }), page, max_tokens: budget })
}

/** The whole answer for one page: every part the tool named, joined in order. */
async function allPartsOf(spec: any, args: Record<string, unknown>): Promise<string> {
  const first = await spec.execute(args, { sessionID: SESSION })
  const parts = Number(first?.structured?.parts ?? 1)
  let text = String(first?.content?.[0]?.text ?? "")
  for (let part = 2; part <= parts; part++) {
    const next = await spec.execute({ ...args, part, digest: first?.structured?.digest }, { sessionID: SESSION })
    text += String(next?.content?.[0]?.text ?? "")
  }
  return text
}

/** The registered `fold_expand` spec, obtained the way the host obtains it, with
 * its backend pointed at this check's real daemon — so the `structured` answer
 * under test comes from the same bytes the wire assertions read. */
async function expandSpec(): Promise<any> {
  const added: any[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: unknown) => unknown) => {
        await fn({
          list: () => added.slice(),
          add: (spec: any) => {
            added.push(spec)
            return spec
          },
        })
      },
    },
  }
  await registerRetrieval(ctx, {
    backend: {
      call: (request: unknown, timeoutMs: number) =>
        Promise.race([
          call(request as Record<string, unknown>),
          new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`timeout ${timeoutMs}`)), timeoutMs)),
        ]),
    },
    timeoutMs: CALL_TIMEOUT_MS,
    maxTokens: 60,
  })
  return added.find((entry) => entry.name === "fold_expand")
}

/** The rows a page served, as handle+text pairs: what a caller walking pages has
 * actually been given, in order. */
function rowPairs(outcome: any): string[] {
  if (outcome?.ok !== true) return []
  return outcome.items.filter((item: any) => item.kind === "row").map((item: any) => `${item.handle}\u0000${item.text}`)
}

try {
  // 1. Two leaves, then the merge the planner offers over them.
  const leaf1 = await proposal()
  check("the daemon offers a leaf fold to build the fixture", leaf1 !== null && !isRollup(leaf1), `sources=${String(leaf1?.span ?? "none")}`)
  if (leaf1 === null) throw new Error("no first fold")
  await commit(leaf1)

  // `up` on a block that has no children is the rung the record itself holds:
  // the block's own summary, named by its own handle, with nothing absorbed.
  const leafUp = await expand("blk:1", "up", 1, 100_000)
  check(
    "up on a block with no children answers that block's own summary",
    leafUp?.ok === true &&
      leafUp?.served === undefined &&
      texts(leafUp).length === 1 &&
      leafUp.items?.[0]?.handle === "b1" &&
      leafUp.items?.[0]?.text === SUMMARY,
    `items=${texts(leafUp).length} handle=${String(leafUp?.items?.[0]?.handle)} served=${String(leafUp?.served)}`,
  )

  rows = [...rows, ...moreRows(24)]
  const leaf2 = await proposal()
  if (leaf2 === null) throw new Error("no second fold")
  await commit(leaf2)
  rows = [...rows, ...moreRows(40)]

  const beforeReply = await expand("blk:1", "full", 1, 100_000)
  const beforeRows = texts(beforeReply)
  check(
    "before any merge the handle answers with its own rows and names no other block",
    beforeReply?.ok === true && beforeRows.length > 1 && beforeReply?.served === undefined,
    `rows=${beforeRows.length} served=${String(beforeReply?.served)}`,
  )
  const beforePages = await expand("blk:1", "full", 1, 60)
  check(
    "the unmerged block pages",
    Number(beforePages?.pages) > 1,
    `pages=${String(beforePages?.pages)}`,
  )

  const merge = await proposal()
  check("the planner now offers a rollup over the two blocks", merge !== null && isRollup(merge), `sources=${String(merge?.sources)}`)
  if (merge === null) throw new Error("no rollup")
  const standing = await commit(merge)
  const top = Math.max(...standing)
  check("the rollup commits and stands", Number.isFinite(top) && standing.length >= 1, `standing=${standing.join(",")}`)

  // 2. The merged handle still answers, says which block the rows come from, and
  //    serves everything the named block covered — nothing dropped, nothing added.
  const afterWhole = await expand("blk:1", "full", 1, 100_000)
  const afterRows = texts(afterWhole)
  check(
    "after the merge the retired handle names the block that now covers it",
    afterWhole?.ok === true && afterWhole?.served === `b${top}`,
    `served=${String(afterWhole?.served)} expected=b${top}`,
  )
  check(
    "the named handle's own rows are still served first, byte for byte",
    afterRows.length > beforeRows.length && beforeRows.every((text, index) => text === afterRows[index]),
    `before=${beforeRows.length} after=${afterRows.length}`,
  )

  const afterPages = await expand("blk:1", "full", 1, 60)
  check(
    "the same handle at the same budget now reports the wider record and says why",
    Number(afterPages?.pages) > Number(beforePages?.pages) && afterPages?.served === `b${top}`,
    `pages ${String(beforePages?.pages)} -> ${String(afterPages?.pages)} served=${String(afterPages?.served)}`,
  )
  const widenedPages = Number(afterPages?.pages)

  // 3. The shim says it in the text, and the page note still walks a real record.
  const target = {
    backend: { call: (request: unknown, timeoutMs: number) => Promise.race([call(request as Record<string, unknown>), new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`timeout ${timeoutMs}`)), timeoutMs))]) },
    session: SESSION,
    timeoutMs: CALL_TIMEOUT_MS,
    maxTokens: 60,
  }
  const first = await shimExpand(target, "blk:1", "full", 1)
  check(
    "the shim reports the block the rows came from",
    first.ok === true && first.served === `b${top}`,
    first.ok ? `served=${String(first.served)} pages=${first.pages}` : JSON.stringify(first).slice(0, 200),
  )
  const note = first.ok ? first.text : ""
  check(
    "the shim's text names the handle and the block that now covers it",
    note.includes(`These rows come from b${top}, which now covers blk:1.`),
    note.slice(-240),
  )
  check(
    "the shim still names the page it served and how to continue",
    note.includes(`page 1 of ${widenedPages}`) && note.includes(`handle: "blk:1"`),
    note.slice(-200),
  )
  const second = await shimExpand(target, "blk:1", "full", 2)
  const secondRows = second.ok ? second.items.filter((item) => item.kind === "row") : []
  const firstRows = first.ok ? first.items.filter((item) => item.kind === "row") : []
  check(
    "following the note's page serves the next rows of the same wider record",
    second.ok === true &&
      second.served === `b${top}` &&
      secondRows.length > 0 &&
      secondRows[0].handle !== firstRows[0]?.handle,
    second.ok ? `served=${String(second.served)} rows=${secondRows.length} first=${String(secondRows[0]?.handle)}` : JSON.stringify(second).slice(0, 200),
  )

  // 3b. The registered tool, not just the shim function: the structured answer a
  //     model reads carries the block that served the rows, and the content says
  //     the same thing in words.
  const spec = await expandSpec()
  const asTool = spec === undefined ? undefined : await spec.execute({ handle: "blk:1", depth: "full", page: 1 }, { sessionID: SESSION })
  // A page over the part budget is cut into parts, and the page line sits in the last one,
  // so the content is read across every part the tool named.
  const asToolText: string = spec === undefined ? "" : await allPartsOf(spec, { handle: "blk:1", depth: "full", page: 1 })
  check(
    "the registered tool reports the served block in its structured answer",
    asTool?.structured?.served === `b${top}` && Number(asTool?.structured?.pages) === widenedPages,
    `structured=${JSON.stringify(asTool?.structured)}`,
  )
  check(
    "and its content says the same in words, before the page note",
    asToolText.includes(`These rows come from b${top}, which now covers blk:1.`) && asToolText.includes(`page 1 of ${widenedPages}`),
    asToolText.slice(-200),
  )
  const asToolUp = spec === undefined ? undefined : await spec.execute({ handle: "blk:1", depth: "up" }, { sessionID: SESSION })
  check(
    "up through the registered tool answers the merge's two children, paged, and says which block served them",
    asToolUp?.structured?.served === `b${top}` && Number(asToolUp?.structured?.pages) === 2,
    `structured=${JSON.stringify(asToolUp?.structured)}`,
  )

  // The rows this walk has already been given, kept so a later merge can be
  // compared against them rather than described.
  const walkedPage1 = rowPairs(first)
  const walkedPage2 = rowPairs(second)

  // 4. A handle two rungs down still answers. Its parent was itself merged away,
  //    and only the grandparent stands: pre-fix this read "has been retired".
  const leaf3 = await proposal()
  check(
    "after the merge the daemon goes on to the rows that arrived while it stood",
    leaf3 !== null && !isRollup(leaf3),
    `span=${String(leaf3?.span ?? "none")}`,
  )
  if (leaf3 !== null && !isRollup(leaf3)) {
    await commit(leaf3)
    rows = [...rows, ...moreRows(24)]
    const leaf4 = await proposal()
    if (leaf4 !== null) await commit(leaf4)
    rows = [...rows, ...moreRows(40)]
    const merge2 = await proposal()
    if (merge2 !== null && isRollup(merge2)) await commit(merge2)
  }
  rows = [...rows, ...moreRows(40)]
  const merge3 = await proposal()
  const depth3 = merge3 !== null && isRollup(merge3) ? await commit(merge3) : []
  const ceilingBlock = depth3.length > 0 ? Math.max(...depth3) : top
  check(
    "a second merge over two rollups stands, so the fixture has a two-rung chain",
    depth3.length >= 1,
    `standing=${depth3.join(",")}`,
  )

  const deep = await expand("blk:1", "full", 1, 100_000)
  const deepRows = texts(deep)
  check(
    "a handle whose immediate parent was merged away is answered, not called retired",
    deep?.ok === true && deepRows.length > 0 && deep?.reason === undefined,
    `reason=${String(deep?.reason)} rows=${deepRows.length} served=${String(deep?.served)}`,
  )
  check(
    "its answer names the standing block that still covers it",
    deep?.served === `b${ceilingBlock}`,
    `served=${String(deep?.served)} expected=b${ceilingBlock}`,
  )
  check(
    "and it still serves that handle's own rows first, byte for byte",
    deepRows.length >= beforeRows.length && beforeRows.every((text, index) => text === deepRows[index]),
    `rows=${deepRows.length} first=${beforeRows.length}`,
  )

  // 4b. Continuity across a SECOND later merge. A page number is re-derived from
  //     current state on every call, so what a caller walked is not a snapshot:
  //     the prefix stays put, the page count and the serving block can change, and
  //     the reply is the only place that change is announced.
  const deepPage1 = await shimExpand(target, "blk:1", "full", 1)
  const deepPage2 = await shimExpand(target, "blk:1", "full", 2)
  check(
    "after a second merge the same page numbers answer from the new standing block",
    deepPage1.ok === true && deepPage1.served === `b${ceilingBlock}` && deepPage2.ok === true && deepPage2.served === `b${ceilingBlock}`,
    `p1=${String(deepPage1.ok ? deepPage1.served : undefined)} p2=${String(deepPage2.ok ? deepPage2.served : undefined)} expected=b${ceilingBlock}`,
  )
  check(
    "the rows already walked are still served in the same order, page for page",
    JSON.stringify(rowPairs(deepPage1)) === JSON.stringify(walkedPage1) &&
      JSON.stringify(rowPairs(deepPage2)) === JSON.stringify(walkedPage2),
    `p1 ${rowPairs(deepPage1).length}/${walkedPage1.length} p2 ${rowPairs(deepPage2).length}/${walkedPage2.length}`,
  )
  check(
    "but the page count the walk was told has changed, so the walk is not a snapshot",
    deepPage2.ok === true && Number(deepPage2.pages) > widenedPages,
    `pages ${widenedPages} -> ${String(deepPage2.ok ? deepPage2.pages : undefined)}`,
  )
  const wasLast = await shimExpand(target, "blk:1", "full", widenedPages)
  check(
    "the page that was last when the walk began is no longer last, and is not presented as an end",
    wasLast.ok === true &&
      wasLast.page === widenedPages &&
      Number(wasLast.pages) > widenedPages &&
      wasLast.text.includes(`page ${widenedPages} of ${String(wasLast.ok ? wasLast.pages : "")}`) &&
      !wasLast.text.includes("This is the last page"),
    `page=${String(wasLast.ok ? wasLast.page : undefined)} pages=${String(wasLast.ok ? wasLast.pages : undefined)}`,
  )
  const noteNow = deepPage2.ok ? deepPage2.text : ""
  check(
    "the note names the serving block at the point of use, so the change is visible where it matters",
    noteNow.includes(`These rows come from b${ceilingBlock}, which now covers blk:1.`) &&
      noteNow.includes(`page 2 of ${String(deepPage2.ok ? deepPage2.pages : "")}`),
    noteNow.slice(-220),
  )

  // 4c. `up` has one meaning at every rung: the children of the block that serves
  //     the handle, or the block's own summary when it has none (asserted above).
  const ceilingUp = await expand(`blk:${ceilingBlock}`, "up", 1, 100_000)
  const ceilingChildren = (ceilingUp?.items ?? []).map((item: any) => item.handle)
  check(
    "up on the standing block answers its own two children, one rung down",
    ceilingUp?.ok === true && ceilingUp?.served === undefined && ceilingChildren.length === 2,
    `children=${ceilingChildren.join(",")} served=${String(ceilingUp?.served)}`,
  )
  const viaMiddle = await expand(`blk:${top}`, "full", 1, 100_000)
  check(
    "a block one rung down that was itself merged away is answered by the standing block",
    viaMiddle?.ok === true && viaMiddle?.served === `b${ceilingBlock}` && texts(viaMiddle).length > 0,
    `served=${String(viaMiddle?.served)} rows=${texts(viaMiddle).length}`,
  )
  check(
    "every resolved answer comes from a later block than the one named: the loop's bound is a direction",
    [afterWhole?.served, deep?.served, deepPage2.ok ? deepPage2.served : undefined].every(
      (served) => served === undefined || Number(String(served).replace(/^b/, "")) > 1,
    ),
    `served=${JSON.stringify([afterWhole?.served, deep?.served, deepPage2.ok ? deepPage2.served : undefined])}`,
  )

  // 5. Honest refusals are untouched: an unknown block, and an unknown row.
  const absent = await expand("blk:9999", "full", 1, 60)
  check(
    "a handle that names no block in this projection is still refused as absent",
    // The refusal keeps its sentence and lists the active blocks after it (protocol status
    // and expand refusals, `active_blocks_line`), so the sentence is matched as a prefix.
    texts(absent).length === 0 &&
      String(absent?.reason).startsWith("no longer available: block 9999 is not in this projection; active blocks: "),
    `reason=${String(absent?.reason)}`,
  )
  const noRow = await expand("row:999999", "full", 1, 60)
  check(
    "a row handle that names nothing is still refused",
    texts(noRow).length === 0 && String(noRow?.reason).includes("names no row in this history"),
    `reason=${String(noRow?.reason)}`,
  )
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`expand-merged-handle: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
