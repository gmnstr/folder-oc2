// The parts a merge writes itself (issue 131): the Constraints block and the Files read list.
//
//   bun checks/merge-parts.ts     (needs project/target/debug/folder-oc2d, or FOLDER_OC2D)
//
// A merge over two leaves that carry rules and reads is asked for its index only. The daemon
// puts the union of the leaves' rules and the list of files their rows read in front of the
// answer, so the stored summary is those parts followed by the index. Three rounds run against
// the real daemon:
//
//   round 1: two leaves with rules and reads. The merge prompt asks for the index alone and
//            states the room left for it. An empty index is refused; the retry takes an index
//            alone, which is stored with both parts in front. The rules are joined once each, in
//            the order of their last statement: a rule the second leaf repeats comes after the
//            permission the first leaf stated, which the second leaf does not repeat. A repeated
//            commit is a repeat. The prompt shown above the conversation is the same template.
//   round 2: two more leaves. An answer that is over the room is refused with over_bound; the
//            retry writes the sections anyway, and they are stored once, without doubles.
//   round 3: a leaf with no Constraints block. The merge over it keeps the whole-document prompt
//            (it still asks for the union of the Constraints blocks).
//
// The file lists are read from the rows, so each leaf's rows read the files its summary lists.
// The check runs against the real debug daemon and deletes its scratch directory.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const SESSION = "ses_merge_parts"
const dir = mkdtempSync(join(tmpdir(), "acp-merge-parts-"))
const LIMIT = 1500
const CALL_TIMEOUT_MS = 10_000

const MERGE_START = "Merge the conversation summaries below"
const INDEX_ASK = "The context manager itself puts a Constraints block and a Files read list in front of your answer"
const WHOLE_ASK = "Build the section from the Constraints items of the input summaries"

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
const settingsPath = join(dir, "settings-merge-now.json")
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
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

type Row = { id: string; raw: Record<string, unknown> }

function userRow(id: string, text: string): Row {
  return { id, raw: { id, role: "user", content: [{ type: "text", text }] } }
}

// A read as the tool part of an assistant message, with the 2.5.1 result text. Each line is long
// enough that the rows the leaves cover give a merge a bound larger than its rules and file list.
function readRow(id: string, path: string, first: number, last: number): Row {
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
    const id = `msg_m_${String(emitted).padStart(3, "0")}`
    out.push({ id, raw: { id, role: index % 2 === 0 ? "user" : "assistant", content: [{ type: "text", text: `note ${emitted}: ${"the reader keeps going. ".repeat(12)}` }] } })
    emitted += 1
  }
  return out
}

let rows: Row[] = [userRow("msg_u0", "read the files and keep the rules")]

// The first offer whose fold satisfies `accept`. Each pass adds filler rows, as the files-read check does.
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
const isLeaf = (fold: any) => !isMerge(fold)
const isMergeWithWhole = (fold: any) => isMerge(fold) && String(fold.prompt).includes(WHOLE_ASK)

async function commit(fold: any, summary: string): Promise<any> {
  return call({ verb: "commit", fold: fold.token, summary })
}

// A leaf's summary carries an index as well as its rules and reads. A merge's bound is what its
// leaves replace, so a merge over leaves that carry only their rules would be smaller than the
// rules and the file list the daemon writes; a real leaf is never that small.
const INDEX_PAD = `Index: ${"the review keeps each module in order and records its line. ".repeat(10)}`
const commitLeaf = (fold: any, summary: string) => commit(fold, `${summary}\n${INDEX_PAD}`)

/** The stored summary that holds `marker`, from the projection the daemon shows after a commit. */
async function storedWith(marker: string): Promise<string> {
  const synced: any = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const projection: any[] = Array.isArray(synced?.projection) ? synced.projection : []
  const found = projection.find((entry: any) => entry.kind === "summary" && typeof entry.text === "string" && entry.text.includes(marker))
  return typeof found?.text === "string" ? found.text : ""
}

const count = (text: string, needle: string) => text.split(needle).length - 1

// The leaves' summaries. Each lists the files its rows read, as the fold prompt asked it to.
const LEAF_1 = [
  "Constraints:",
  "- rule: keep the tests green (user, m1)",
  "- allowed: run bun test in the repository root (user, m1)",
  "End constraints.",
  "",
  "Files read:",
  "- src/adapters/adapter-001.ts: lines 1-5",
  "- src/adapters/adapter-002.ts: lines 1-5",
  "",
  "Goal: review the adapters",
  "Open objectives: none",
].join("\n")
const LEAF_2 = [
  "Constraints:",
  "- rule: keep the tests green (user, m1)",
  "- lifted: run bun test in the repository root was withdrawn (user, m4)",
  "End constraints.",
  "",
  "Files read:",
  "- src/a.ts: lines 1-3",
  "",
  "Goal: read the entry point",
  "Open objectives: none",
].join("\n")
const LEAF_3 = ["Constraints:", "- rule: no force pushes (user, m7)", "End constraints.", "", "Files read:", "- src/c.ts: lines 1-4", "", "Goal: the third batch", "Open objectives: none"].join("\n")
const LEAF_4 = ["Constraints:", "- allowed: push to a branch (user, m8)", "End constraints.", "", "Files read:", "- src/d.ts: lines 1-2", "", "Goal: the fourth batch", "Open objectives: none"].join("\n")
const LEAF_PLAIN = ["Files read:", "- src/e.ts: lines 1-2", "", "Goal: a leaf with no rules", "Open objectives: none"].join("\n")
const LEAF_5 = ["Constraints:", "- rule: keep the tests green (user, m1)", "End constraints.", "", "Files read:", "- src/f.ts: lines 1-2", "", "Goal: the last batch", "Open objectives: none"].join("\n")

try {
  // Round 1. Two leaves with rules and reads.
  rows = [...rows, readRow("msg_r1", "src/adapters/adapter-001.ts", 1, 5), readRow("msg_r2", "src/adapters/adapter-002.ts", 1, 5), ...filler(30)]
  const leaf1 = await nextOffer(isLeaf, "leaf fold over the adapter reads")
  await commitLeaf(leaf1, LEAF_1)
  rows = [...rows, userRow("msg_u1", "now the entry point"), readRow("msg_r3", "src/a.ts", 1, 3), ...filler(30)]
  const leaf2 = await nextOffer(isLeaf, "leaf fold over the entry point read")
  await commitLeaf(leaf2, LEAF_2)

  const merge1 = await nextOffer(isMerge, "merge over the two leaves")
  const merge1Prompt = String(merge1.prompt)
  check("the merge asks for its index only, and does not ask for the union of the rules", merge1Prompt.includes(INDEX_ASK) && !merge1Prompt.includes(WHOLE_ASK), `prompt=${merge1Prompt.length} chars`)
  check("the merge prompt states the room left for the index", merge1Prompt.includes(`longer than ${merge1.bound_tokens} tokens is refused`), `bound_tokens=${merge1.bound_tokens}`)
  check("the merge prompt still shows each leaf's list of files, in the merged form", merge1Prompt.includes("- src/adapters/adapter-*.ts: 001 1-5, 002 1-5") && merge1Prompt.includes("- src/a.ts: lines 1-3"))

  const inView: any = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows, prompt_in_view: true })
  const inViewPrompt = String(inView?.fold?.prompt_in_view ?? "")
  check("the in-view prompt of the merge is the same index template", inViewPrompt.startsWith(MERGE_START) && inViewPrompt.includes(INDEX_ASK), `in_view=${inViewPrompt.length} chars`)

  const empty = await commit(merge1, "   \n")
  check("an empty index is refused as an empty summary", empty?.ok === false && empty?.error?.code === "empty_summary", JSON.stringify(empty?.error ?? empty).slice(0, 160))

  const merge1Again = await nextOffer(isMerge, "the retry of the refused merge")
  const INDEX_1 = "Goal: review the adapters and the entry point\nOpen objectives: none"
  const accepted = await commit(merge1Again, INDEX_1)
  check("an index alone is accepted", accepted?.ok === true, JSON.stringify(accepted?.error ?? "").slice(0, 160))
  const stored1 = await storedWith("Goal: review the adapters and the entry point")
  check("the stored merge holds the union of the rules, then the list of files, then the index", stored1.startsWith(
    [
      "Constraints:",
      "- allowed: run bun test in the repository root (user, m1)",
      "- rule: keep the tests green (user, m1)",
      "- lifted: run bun test in the repository root was withdrawn (user, m4)",
      "End constraints.",
      "",
      "Files read:",
      "- src/adapters/adapter-*.ts: 001 1-5, 002 1-5",
      "- src/a.ts: lines 1-3",
      "",
      INDEX_1,
    ].join("\n"),
  ), JSON.stringify(stored1).slice(0, 400))
  const repeat: any = await commit(merge1Again, INDEX_1)
  check("a repeated commit of the same merge is a repeat", repeat?.ok === true && repeat?.applied === false, JSON.stringify(repeat).slice(0, 160))

  // Round 2. Two more leaves; the answer is over the room, then the retry writes the sections anyway.
  rows = [...rows, userRow("msg_u2", "the next two batches"), readRow("msg_r4", "src/c.ts", 1, 4), ...filler(30)]
  const leaf3 = await nextOffer(isLeaf, "leaf fold over the third batch")
  await commitLeaf(leaf3, LEAF_3)
  rows = [...rows, userRow("msg_u3", "and the fourth"), readRow("msg_r5", "src/d.ts", 1, 2), ...filler(30)]
  const leaf4 = await nextOffer(isLeaf, "leaf fold over the fourth batch")
  await commitLeaf(leaf4, LEAF_4)

  const merge2 = await nextOffer(isMerge, "merge over the third and fourth batches")
  const room = Number(merge2.bound_tokens)
  const over = "a long line of index text that is not a rule. ".repeat(Math.ceil((room * 4 + 400) / 46))
  const refused: any = await commit(merge2, over)
  check("an index over the room is refused with over_bound", refused?.ok === false && refused?.error?.code === "over_bound", JSON.stringify(refused?.error ?? refused).slice(0, 160))

  const merge2Again = await nextOffer(isMerge, "the retry of the over-room merge")
  const SECTIONS_ANSWER = [
    "Constraints:",
    "- rule: no force pushes (user, m7)",
    "End constraints.",
    "Files read:",
    "- src/c.ts: lines 1-4",
    "",
    "Goal: the third and fourth batches",
    "Open objectives: none",
  ].join("\n")
  const sectioned: any = await commit(merge2Again, SECTIONS_ANSWER)
  check("an answer that writes the sections anyway is accepted", sectioned?.ok === true, JSON.stringify(sectioned?.error ?? "").slice(0, 160))
  const stored2 = await storedWith("Goal: the third and fourth batches")
  check(
    "the sections the answer wrote are stored once, in front of the index",
    count(stored2, "Constraints:") === 1 && count(stored2, "Files read:") === 1 && stored2.startsWith("Constraints:\n- rule: no force pushes (user, m7)\n- allowed: push to a branch (user, m8)\nEnd constraints.\n\nFiles read:\n- src/c.ts: lines 1-4\n- src/d.ts: lines 1-2\n\nGoal: the third and fourth batches"),
    JSON.stringify(stored2).slice(0, 300),
  )

  // Round 3. A leaf with no Constraints block: the merge over it keeps the whole-document prompt.
  // A merge of the earlier merges may be offered first; it is committed with an index alone, so the
  // leaves below are folded before the merge that takes them in.
  const foldLeaf = async (summary: string, label: string) => {
    for (let pass = 0; pass < 6; pass += 1) {
      const fold = await nextOffer(() => true, label)
      if (!isMerge(fold)) return commitLeaf(fold, summary)
      await commit(fold, "Goal: interim merge\nOpen objectives: none")
    }
    throw new Error(`the daemon offered no leaf fold for ${label}`)
  }
  rows = [...rows, userRow("msg_u4", "one more batch"), readRow("msg_r6", "src/e.ts", 1, 2), ...filler(30)]
  await foldLeaf(LEAF_PLAIN, "the leaf with no rules")
  rows = [...rows, userRow("msg_u5", "and the last one"), readRow("msg_r7", "src/f.ts", 1, 2), ...filler(30)]
  await foldLeaf(LEAF_5, "the leaf with rules again")
  const whole = await nextOffer(isMergeWithWhole, "merge over a leaf with no rules, asking for the union of the blocks")
  check("a merge over a leaf with no Constraints block keeps the whole-document prompt", String(whole.prompt).includes(WHOLE_ASK) && !String(whole.prompt).includes(INDEX_ASK))
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`merge-parts: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
