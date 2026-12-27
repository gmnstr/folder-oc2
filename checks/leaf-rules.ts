// A leaf summary writes its own rules (issue 131): the Constraints block holds the rules the
// leaf adds, the daemon writes the Files read list, and the model writes the index.
//
//   bun checks/leaf-rules.ts     (needs project/target/debug/folder-oc2d, or FOLDER_OC2D)
//
// Two sessions run against the real debug daemon.
//
//   session ses_leaf_rules: one leaf after another. Each check states what it proves in its name.
//   session ses_leaf_rules_merge: two leaves, then the merge over them.
//
// A merge that the daemon offers between two leaves is committed with an index alone, as the
// merge check does, so the leaf steps see the rules of those merges as standing items.
// The check runs against the real debug daemon and deletes its scratch directory.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

let session = "ses_leaf_rules"
const dir = mkdtempSync(join(tmpdir(), "acp-leaf-rules-"))
const LIMIT = 1500
const CALL_TIMEOUT_MS = 10_000

const MERGE_START = "Merge the conversation summaries below"
const INDEX_ASK = "The context manager itself puts a Constraints block and a Files read list in front of your answer"
const NONE_NEW = "- none new here; rules in earlier summaries still apply"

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
const settingsPath = join(dir, "settings-leaf-now.json")
writeFileSync(settingsPath, JSON.stringify(tuned))

const child = Bun.spawn(daemonArgv(dir, [], settingsPath), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
const decoder = new TextDecoder()
let buffer = ""
const waiting: Array<{ settle(reply: any): void; fail(error: Error): void }> = []

void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error("the daemon closed its stdout"))
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      waiting.shift()?.settle(JSON.parse(line))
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
    child.stdin.write(`${JSON.stringify({ version: 2, session, ...request })}\n`)
    child.stdin.flush?.()
  })
}

type Row = { id: string; raw: Record<string, unknown> }

function userRow(id: string, text: string): Row {
  return { id, raw: { id, role: "user", content: [{ type: "text", text }] } }
}

// A read as the tool part of an assistant message, with the 2.5.1 result text.
let reads = 0
function readRow(path: string, first: number, last: number): Row {
  const id = `msg_read_${reads}`
  reads += 1
  const padding = "x".repeat(200)
  const numbered = Array.from({ length: last - first + 1 }, (_, index) => `${first + index}: code of ${path} ${padding}`).join("\n")
  const text = `Read file ${path}, lines ${first}-${last}\n${numbered}`
  return {
    id,
    raw: { id, role: "assistant", content: [{ type: "tool", name: "read", state: { status: "completed", input: { path }, content: [{ type: "text", text }] } }] },
  }
}

let emitted = 0
function filler(count: number): Row[] {
  const out: Row[] = []
  for (let index = 0; index < count; index += 1) {
    const id = `msg_f_${String(emitted).padStart(3, "0")}`
    out.push({ id, raw: { id, role: index % 2 === 0 ? "user" : "assistant", content: [{ type: "text", text: `note ${emitted}: ${"the reader keeps going. ".repeat(12)}` }] } })
    emitted += 1
  }
  return out
}

let rows: Row[] = []

// The first offer whose fold satisfies `accept`. Each pass adds filler rows.
async function nextOffer(accept: (fold: any) => boolean, label: string): Promise<any> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const synced: any = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
    const fold = synced?.fold ?? null
    if (fold !== null && accept(fold)) return fold
    rows = [...rows, ...filler(20)]
  }
  throw new Error(`the daemon offered no ${label}`)
}

const isMerge = (fold: any) => String(fold.prompt ?? "").startsWith(MERGE_START)

async function commit(fold: any, summary: string): Promise<any> {
  return call({ verb: "commit", fold: fold.token, summary })
}

/** The stored summary that holds `marker`, from the projection the daemon shows after a commit. */
async function storedWith(marker: string): Promise<string> {
  const synced: any = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const projection: any[] = Array.isArray(synced?.projection) ? synced.projection : []
  const found = projection.find((entry: any) => entry.kind === "summary" && typeof entry.text === "string" && entry.text.includes(marker))
  return typeof found?.text === "string" ? found.text : ""
}

const count = (text: string, needle: string) => text.split(needle).length - 1

// The end of every index. It is as long as a small real one: a merge's bound is what its summaries hold, and
// with two short lines the daemon's parts would fill more than half of it, so the model would be asked for
// the whole document and this check's fixed answers would lose the rules.
const OPEN = `Open objectives: none\nIndex: ${"the review keeps each module in order and records its line. ".repeat(10)}`.trimEnd()

// Whether a merge offered on the way was asked for more than its index: the rules are then not the daemon's.
let wholeMerges = 0

/** The offer of a leaf fold. A merge offered on the way is committed with an index alone. */
async function foldLeaf(label: string): Promise<any> {
  for (let pass = 0; pass < 6; pass += 1) {
    const fold = await nextOffer(() => true, label)
    if (!isMerge(fold)) return fold
    if (!String(fold.prompt).includes(INDEX_ASK)) wholeMerges += 1
    await commit(fold, lines("Goal: interim merge", OPEN))
  }
  throw new Error(`the daemon offered no leaf fold for ${label}`)
}

/** Adds one read of `path` and the rows after it, then offers the leaf fold that covers them. */
async function leafFold(path: string, first: number, last: number, label: string): Promise<any> {
  rows = [...rows, readRow(path, first, last), ...filler(30)]
  return foldLeaf(label)
}

// The rules and the permission the leaves state. The words are the user's.
const RULE_1 = "- rule: keep the tests green (user, m1)"
const ALLOW_1 = "- allowed: run bun test in the repository root (user, m2)"
const RULE_2 = "- rule: write the report in English (user, m3)"
const RULE_1_WORD = "- rule: keep the tests passing (user, m1)"
const LIFT_1 = "- lifted: run bun test in the repository root was withdrawn (user, m5)"

const block = (items: string[]) => ["Constraints:", ...items, "End constraints."].join("\n")
const lines = (...parts: string[]) => parts.join("\n")

try {
  // ses_leaf_rules

  // Step 1. The first leaf states two rules; the stored summary keeps both and gets the computed list.
  const fold1 = await leafFold("src/one.ts", 1, 4, "the first leaf")
  const reply1 = await commit(fold1, lines(block([RULE_1, ALLOW_1]), "", "Goal: step one", OPEN))
  const stored1 = await storedWith("Goal: step one")
  check(
    "the first summary keeps all its rules and gets the computed file list",
    reply1?.ok === true && stored1 === lines(block([RULE_1, ALLOW_1]), "", "Files read:", "- src/one.ts: lines 1-4", "", "Goal: step one", OPEN),
    JSON.stringify(stored1).slice(0, 300),
  )

  // Step 2. The second leaf copies both old rules and adds one: only the new rule is stored.
  const fold2 = await leafFold("src/two.ts", 1, 2, "the second leaf")
  await commit(fold2, lines(block([RULE_1, ALLOW_1, RULE_2]), "", "Goal: step two", OPEN))
  const stored2 = await storedWith("Goal: step two")
  check(
    "a second summary that copies the old rules stores only the rule it adds",
    stored2 === lines(block([RULE_2]), "", "Files read:", "- src/two.ts: lines 1-2", "", "Goal: step two", OPEN),
    JSON.stringify(stored2).slice(0, 300),
  )

  // Step 3. The third leaf adds nothing: the block says so.
  const fold3 = await leafFold("src/three.ts", 1, 2, "the third leaf")
  await commit(fold3, lines(block([RULE_1, ALLOW_1, RULE_2]), "", "Goal: step three", OPEN))
  const stored3 = await storedWith("Goal: step three")
  check(
    "a third summary that adds nothing stores the none-new-here line",
    stored3 === lines(block([NONE_NEW]), "", "Files read:", "- src/three.ts: lines 1-2", "", "Goal: step three", OPEN),
    JSON.stringify(stored3).slice(0, 300),
  )

  // Step 4. One word of an old rule changes: the changed rule is kept.
  const fold4 = await leafFold("src/four.ts", 1, 3, "the fourth leaf")
  await commit(fold4, lines(block([RULE_1_WORD]), "", "Goal: step four", OPEN))
  const stored4 = await storedWith("Goal: step four")
  check(
    "a rule that changes one word from an old rule is stored",
    stored4 === lines(block([RULE_1_WORD]), "", "Files read:", "- src/four.ts: lines 1-3", "", "Goal: step four", OPEN),
    JSON.stringify(stored4).slice(0, 300),
  )

  // Step 5. The user withdraws the permission.
  const fold5 = await leafFold("src/five.ts", 1, 2, "the fifth leaf")
  await commit(fold5, lines(block([LIFT_1]), "", "Goal: step five", OPEN))
  const stored5 = await storedWith("Goal: step five")
  check(
    "a withdrawal is stored as its lifted item",
    stored5 === lines(block([LIFT_1]), "", "Files read:", "- src/five.ts: lines 1-2", "", "Goal: step five", OPEN),
    JSON.stringify(stored5).slice(0, 300),
  )

  // Step 6. The user sets the permission again in the same words: the last statement is stored.
  const fold6 = await leafFold("src/six.ts", 1, 2, "the sixth leaf")
  await commit(fold6, lines(block([ALLOW_1]), "", "Goal: step six", OPEN))
  const stored6 = await storedWith("Goal: step six")
  check(
    "a permission set again in the words it had before is stored after its withdrawal",
    stored6 === lines(block([ALLOW_1]), "", "Files read:", "- src/six.ts: lines 1-2", "", "Goal: step six", OPEN),
    JSON.stringify(stored6).slice(0, 300),
  )

  check("the merges on the way kept the rules themselves", wholeMerges === 0, `whole-document merges=${wholeMerges}`)

  // Step 7. An answer without a Constraints block is stored as written, after the file list.
  const fold7 = await leafFold("src/seven.ts", 1, 2, "the seventh leaf")
  const reply7 = await commit(fold7, lines("Goal: step seven, no block", OPEN))
  const stored7 = await storedWith("Goal: step seven, no block")
  check(
    "an answer without a Constraints block is stored as written after the computed file list",
    reply7?.ok === true && stored7 === lines("Files read:", "- src/seven.ts: lines 1-2", "", "Goal: step seven, no block", OPEN),
    JSON.stringify(stored7).slice(0, 300),
  )

  // Step 8. An answer over the room is refused with over_bound; the retry of the same fold is stored.
  const fold8 = await leafFold("src/eight.ts", 1, 2, "the eighth leaf")
  const room = Number(fold8.bound_tokens)
  const over = "a long line of index text that is not a rule. ".repeat(Math.ceil((room * 4 + 400) / 46))
  const refused: any = await commit(fold8, over)
  check("an answer over the room is refused with over_bound", refused?.ok === false && refused?.error?.code === "over_bound", JSON.stringify(refused?.error ?? refused).slice(0, 160))
  const fold8Again = await foldLeaf("the retry of the refused leaf")
  const reply8 = await commit(fold8Again, lines("Goal: step eight", OPEN))
  const stored8 = await storedWith("Goal: step eight")
  check(
    "the retry of a refused answer is stored, and the refused text is not",
    reply8?.ok === true && !stored8.includes("a long line of index text") && stored8 === lines("Files read:", "- src/eight.ts: lines 1-2", "", "Goal: step eight", OPEN),
    JSON.stringify(stored8).slice(0, 200),
  )

  // Step 9. A repeated commit of the same fold is a repeat and writes nothing again.
  const fold9 = await leafFold("src/nine.ts", 1, 2, "the ninth leaf")
  const first9: any = await commit(fold9, lines("Goal: step nine", OPEN))
  const repeat9: any = await commit(fold9, lines("Goal: step nine", OPEN))
  const stored9 = await storedWith("Goal: step nine")
  check(
    "a repeated commit of a leaf fold is a repeat, and the summary is stored once",
    first9?.ok === true && repeat9?.ok === true && repeat9?.applied === false && count(stored9, "Goal: step nine") === 1,
    JSON.stringify(repeat9).slice(0, 160),
  )

  // Step 10. A Files read section with a file the reads did not show is not stored.
  const fold10 = await leafFold("src/ten.ts", 1, 2, "the tenth leaf")
  await commit(fold10, lines("Constraints:", "- none", "End constraints.", "", "Files read:", "- src/invented.ts: lines 1-9", "", "Goal: step ten", OPEN))
  const stored10 = await storedWith("Goal: step ten")
  check(
    "a Files read section with an invented file is not stored; the computed list is",
    !stored10.includes("invented") && stored10.includes("- src/ten.ts: lines 1-2") && count(stored10, "Files read:") === 1,
    JSON.stringify(stored10).slice(0, 300),
  )

  // ses_leaf_rules_merge

  session = "ses_leaf_rules_merge"
  rows = [userRow("msg_mu0", "keep the rules of the two leaves")]

  // Leaf one states a rule and a permission. Leaf two repeats the rule and withdraws the permission.
  const mergeLeaf1 = await leafFold("src/m1.ts", 1, 2, "the first merge leaf")
  await commit(mergeLeaf1, lines(block([RULE_1, ALLOW_1]), "", "Goal: merge leaf one", OPEN))
  const mergeLeaf2 = await leafFold("src/m2.ts", 1, 2, "the second merge leaf")
  await commit(mergeLeaf2, lines(block([RULE_1, LIFT_1]), "", "Goal: merge leaf two", OPEN))

  const merge = await nextOffer(isMerge, "merge over the two leaves")
  await commit(merge, lines("Goal: merged", OPEN))
  const storedMerge = await storedWith("Goal: merged")
  check(
    "a merge over the leaves shows each rule once, ending with the last statement, and keeps the lifted item after its rule",
    storedMerge.startsWith(lines(block([ALLOW_1, RULE_1, LIFT_1]), "", "Files read:")) && count(storedMerge, RULE_1) === 1,
    JSON.stringify(storedMerge).slice(0, 300),
  )
  check("the merge prompt asks for its index only", String(merge.prompt).includes(INDEX_ASK), `prompt=${String(merge.prompt).length} chars`)
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`leaf-rules: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
