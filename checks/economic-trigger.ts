// Economic-trigger checks over the real `folder-oc2d` daemon.
//
// Run: bun checks/economic-trigger.ts
//
// A fold is due by token mass even while the projection is far under the pressure
// band, once the eligible history reaches `fold_range_tokens`. The settings are the
// operator's profile, project/profiles/default.json, with the economic keys stated here.
// Each scenario names the observation that fails when the trigger is missing, so a
// green line could have been red.
//
// Rows are about 405 tokens each (1 620 characters), so 40 rows is about 16 000 tokens
// and 150 rows about 60 000. The band is 0.75 of the target: with a 120 000-token
// target it starts at 90 000, which 150 rows never reach.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
const { Backend } = await import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
import { gateDaemonBinary } from "./daemon-args.ts"

const ROOT = join(import.meta.dir, "..")
const DEFAULT_PROFILE_DOC = JSON.parse(readFileSync(join(ROOT, "project", "profiles", "default.json"), "utf8"))
const SHIPPED = JSON.parse(readFileSync(join(ROOT, "project", "settings-v3.json"), "utf8"))

// Bounded: a hung daemon is a named failure, not a stalled sweep.
const WATCHDOG_MS = 900_000
const watchdog = setTimeout(() => {
  console.error(`FAIL checks/economic-trigger.ts exceeded its ${WATCHDOG_MS} ms bound; killing the run`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref?.()

const TARGET = 120_000
const RANGE = 20_000
const TAIL = 8_000
const ROW_TOKENS = 405

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`)
  if (!ok) failures++
}

function economicFile(tag: string, overrides: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), `acp-economic-${tag}-`))
  const path = join(dir, "policy.json")
  writeFileSync(path, JSON.stringify({
    ...DEFAULT_PROFILE_DOC,
    fold_range_tokens: RANGE,
    fold_keep_tail_tokens: TAIL,
    fold_target_tokens: 2_000,
    tier_mass_share: 0.1,
    ...overrides,
  }))
  return path
}

function rows(count: number, from = 0) {
  return Array.from({ length: count }, (_, k) => {
    const i = from + k
    const text = `row ${i}: ${"lorem ipsum dolor sit amet ".repeat(60)}`
    return { id: `msg_${String(i).padStart(3, "0")}`, type: "user", text, raw: { id: `msg_${String(i).padStart(3, "0")}`, type: "user", text } }
  })
}

// The request the shim sends: the same wire shape `checks/abandoned.ts` uses.
type Reply = Record<string, any>
function sync(backend: any, session: string, rowSet: ReturnType<typeof rows>): Promise<Reply> {
  return backend.call({ version: 2, verb: "sync", session, target_tokens: TARGET, deficit: 0, rows: rowSet }, 60_000)
}

function sourcesOf(fold: any): string[] {
  return Array.isArray(fold?.sources) ? fold.sources.map(String) : []
}

async function scenario(tag: string, overrides: Record<string, unknown>, body: (backend: any, settings: any) => Promise<void>) {
  const settingsPath = economicFile(tag, overrides)
  const settings = await readSettings(settingsPath)
  const dir = mkdtempSync(join(tmpdir(), `acp-economic-state-${tag}-`))
  const backend = new Backend(gateDaemonBinary().path, dir, settingsPath)
  try {
    await body(backend, settings)
  } finally {
    await backend.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

// Tool exchanges, in the row shape checks/tiers.ts sends: a call on one row and its
// result on the next, every PAIR rows.
const PAIR = 24
const CALL_AT = 11
// The filler length moves the 20K mark and the 8K tail against the pairs: the planner
// always starts at the oldest row, so only the row sizes change where a run ends.
const fillOf = (r: number) => "lorem ipsum dolor sit amet ".repeat(r)
const rowId = (i: number) => `msg_${String(i).padStart(3, "0")}`
const isCallRow = (i: number) => i % PAIR === CALL_AT
function toolRow(i: number, r = 60) {
  const FILL = fillOf(r)
  const id = rowId(i)
  if (isCallRow(i)) {
    return { id, type: "assistant", raw: { type: "assistant", content: [{ type: "tool-call", id: `call_${i}`, name: "read", input: { path: `file ${i}`, body: FILL } }] } }
  }
  if (i % PAIR === CALL_AT + 1) {
    return { id, type: "tool", raw: { type: "tool", content: [{ type: "tool-result", id: `call_${i - 1}`, result: { output: `contents ${i} ${FILL}` } }] } }
  }
  return { id, type: "user", raw: { type: "user", text: `row ${i} ${FILL}` } }
}
const toolRows = (n: number, r = 60) => Array.from({ length: n }, (_, i) => toolRow(i, r))

const isMerge = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

async function commitOf(backend: any, session: string, fold: any, summary: string): Promise<Record<string, any>> {
  return backend.call({ version: 2, verb: "commit", session, fold: fold.token, summary }, 60_000)
}

const oldError = console.error
try {
  console.error = () => {}

  // Under the range: nothing is offered. Eligible mass is about 16 000 - 8 000 = 8 000.
  await scenario("under", {}, async (backend) => {
    const reply = await sync(backend, "ses_under", rows(40))
    check("under 20K eligible, nothing is offered", !reply.fold, `tokens=${reply.tokens}`)
  })

  // OpenCode gives a tool result no id of its own, and leaves some rows nameless. A paired
  // result folds with the row that made the call. A nameless row with no call stays, and the
  // rows behind it still fold.
  await scenario("nameless", {}, async (backend) => {
    const nameless = toolRows(150).map((row, i) => (i % PAIR === CALL_AT + 1 ? { ...row, id: "" } : row))
    const fold = (await sync(backend, "ses_nameless", nameless as any)).fold
    check("a history with nameless tool results is folded by mass", fold?.trigger === "economic", `trigger=${fold?.trigger}`)
    check("the fold covers the rows that made the calls", sourcesOf(fold).includes(rowId(CALL_AT)), sourcesOf(fold).slice(0, 14).join(" "))
    const done = await commitOf(backend, "ses_nameless", fold, "A summary of the first rows.")
    check("and it commits", done.applied === true, JSON.stringify(done).slice(0, 160))
    const walled = rows(150).map((row, i) => (i === 3 ? { ...row, id: "", raw: { type: "user", text: row.text } } : row))
    const behind = (await sync(backend, "ses_walled", walled as any)).fold
    check("a nameless row early on does not stop the rows behind it", behind?.trigger === "economic" && sourcesOf(behind)[0] === rowId(4), `trigger=${behind?.trigger} first=${sourcesOf(behind)[0]}`)
  })

  // One row that passes the range alone is no fold: a fold covers at least two rows. The next row
  // joins it.
  await scenario("one-large-row", {}, async (backend) => {
    const large = rows(60, 0).map((row, i) => (i === 0 ? { ...row, text: fillOf(3_100), raw: { ...row.raw, text: fillOf(3_100) } } : row))
    const fold = (await sync(backend, "ses_large", large)).fold
    check("a first row past the range on its own is folded with the next one", fold?.trigger === "economic" && sourcesOf(fold)[0] === rowId(0) && sourcesOf(fold).length === 2, `trigger=${fold?.trigger} sources=${sourcesOf(fold).length}`)
  })

  // Past the range: offered far below the band; the newest 8K tokens stay out.
  await scenario("past", {}, async (backend) => {
    const reply = await sync(backend, "ses_past", rows(150))
    const fold = reply.fold
    check("past 20K eligible, a fold is offered", Boolean(fold), `tokens=${reply.tokens}`)
    check("the offer names the economic trigger", fold?.trigger === "economic", `trigger=${fold?.trigger}`)
    check("the view is far below the band when it is offered", Number(reply.tokens) < 0.75 * TARGET * 0.8, `tokens=${reply.tokens}`)
    const ids = sourcesOf(fold)
    const newest = rows(15, 135).map((row) => row.id)
    check(
      "the newest 8K tokens are not in the fold",
      newest.every((id) => !ids.includes(id)),
      `sources=${ids.length} first=${ids[0]} last=${ids[ids.length - 1]}`,
    )
    check("the fold covers rows", ids.length > 0)
  })

  // A standing offer is repeated while the band is quiet, with the same token.
  await scenario("standing", {}, async (backend) => {
    const first = await sync(backend, "ses_standing", rows(150))
    const again = await sync(backend, "ses_standing", rows(150))
    check(
      "a standing economic offer is repeated under the band with the same token",
      Boolean(first.fold) && again.fold?.token === first.fold?.token,
    )
  })

  // After a commit the next offer waits for another range of eligible mass.
  await scenario("waits", {}, async (backend) => {
    const first = await sync(backend, "ses_waits", rows(150))
    const committed = sourcesOf(first.fold)
    const done = await backend.call(
      { version: 2, verb: "commit", session: "ses_waits", fold: first.fold.token, summary: "A short summary of the older rows." },
      60_000,
    )
    check("the economic fold commits", done.applied === true || done.ok === true, JSON.stringify(done).slice(0, 160))
    // Remaining eligible mass: the rows before the tail, less what was folded. Ten rows
    // beyond the tail is about 4 000 tokens, under the range, so no offer.
    const shortBy = committed.length + TAIL / ROW_TOKENS + 10
    const quiet = await sync(backend, "ses_waits", rows(Math.floor(shortBy)))
    check("after the commit, under another range of eligible mass, nothing is offered", !quiet.fold, `rows=${Math.floor(shortBy)}`)
    const more = await sync(backend, "ses_waits", rows(150 + 60))
    const next = sourcesOf(more.fold)
    check(
      "with another range of eligible mass, the next offer covers rows the commit did not fold",
      Boolean(more.fold) && next.every((id) => !committed.includes(id)),
    )
  })

  // Rows appended between offer and commit stay verbatim.
  await scenario("appended", {}, async (backend) => {
    const first = await sync(backend, "ses_appended", rows(150))
    const offered = first.fold
    const later = rows(155)
    await sync(backend, "ses_appended", later)
    await backend.call(
      { version: 2, verb: "commit", session: "ses_appended", fold: offered.token, summary: "A short summary of the older rows." },
      60_000,
    )
    const after = await sync(backend, "ses_appended", later)
    const covers = JSON.stringify(after.projection ?? [])
    const appendedVerbatim = ["msg_150", "msg_151", "msg_152", "msg_153", "msg_154"].every((id) => covers.includes(id))
    check("rows appended between offer and commit stay in the projection", appendedVerbatim)
  })

  // Off at 0: the shipped file offers nothing under the band.
  await scenario("off", { fold_range_tokens: 0, fold_keep_tail_tokens: 0, fold_target_tokens: 0, tier_mass_share: 0 }, async (backend) => {
    const reply = await sync(backend, "ses_off", rows(150))
    check("with the trigger off at 0, nothing is offered under the band", !reply.fold, `tokens=${reply.tokens}`)
  })

  // The shipped settings: none of this happens.
  const shippedPath = join(ROOT, "project", "settings-v3.json")
  const shippedDir = mkdtempSync(join(tmpdir(), "acp-economic-shipped-"))
  const shippedBackend = new Backend(gateDaemonBinary().path, shippedDir, shippedPath)
  try {
    const reply = await sync(shippedBackend, "ses_shipped", rows(150))
    check("with project/settings-v3.json, nothing is offered under the band", !reply.fold && (SHIPPED.fold_range_tokens ?? 0) === 0, `tokens=${reply.tokens}`)
  } finally {
    await shippedBackend.stop()
    rmSync(shippedDir, { recursive: true, force: true })
  }

  // Tool exchanges: a call and its result are one unit. For every history length in
  // the sweep, the 20K mark and the 8K tail each land wherever the arithmetic puts them;
  // no offered fold may contain one half of a pair. The sweep is wide enough that the
  // boundary falls between a call and its result for several lengths.
  await scenario("tool-exchanges", {}, async (backend) => {
    let offers = 0
    let cuts: string[] = []
    let markAtCall = 0
    let endsOnResult = 0
    let tailOnResult = 0
    let markBetween = 0
    const n = 130
    for (let r = 30; r <= 70; r++) {
      const session = `ses_tool_${r}`
      // Where the newest 8K tokens begin, by the row sizes the check sent (chars / 4).
      let acc = 0
      let tailStart = 0
      for (let i = n - 1; i >= 0; i--) {
        acc += Math.ceil(JSON.stringify(toolRow(i, r).raw).length / 4)
        if (acc >= TAIL) {
          tailStart = i
          break
        }
      }
      if (tailStart % PAIR === CALL_AT + 1) tailOnResult++
      // Where the oldest run reaches the range, by the same sizes: a call there means the
      // 20K mark falls between that call and its result.
      let run = 0
      let mark = -1
      for (let i = 0; i < n; i++) {
        run += Math.ceil(JSON.stringify(toolRow(i, r).raw).length / 4)
        if (run >= RANGE) {
          mark = i
          break
        }
      }
      if (mark >= 0 && isCallRow(mark)) markBetween++
      const reply = await backend.call({ version: 2, verb: "sync", session, target_tokens: TARGET, deficit: 0, rows: toolRows(n, r) }, 60_000)
      const fold = reply.fold
      if (!fold) continue
      offers++
      const ids = new Set(sourcesOf(fold))
      for (let c = CALL_AT; c + 1 < n; c += PAIR) {
        const call = rowId(c)
        const result = rowId(c + 1)
        if (ids.has(call) !== ids.has(result)) cuts.push(`r=${r} ${call}/${result}`)
      }
      const last = sourcesOf(fold).at(-1)
      if (last !== undefined && isCallRow(Number(last.replace(/^msg_/, "")))) markAtCall++
      if (last !== undefined && Number(last.replace(/^msg_/, "")) % PAIR === CALL_AT + 1) endsOnResult++
      await backend.call({ version: 2, verb: "abandon", session, fold: fold.token }, 60_000)
    }
    check("tool-exchange sweep offers folds", offers > 0, `offers=${offers}`)
    check("the 8K tail begins between a call and its result for some lengths", tailOnResult > 0, `lengths=${tailOnResult}`)
    check(
      "the 20K mark falls between a call and its result for some lengths, and no fold cuts a pair",
      markBetween > 0 && markAtCall === 0 && cuts.length === 0,
      `mark between a pair=${markBetween} folds ending on a call=${markAtCall} folds ending on a result=${endsOnResult} halves cut=${cuts.length}${cuts.length ? ` first=${cuts[0]}` : ""}`,
    )
  })

  // Merges fire only when both the tier threshold and the mass share are met. The
  // positive run commits leaves until a merge is offered; the merge must be economic,
  // commit, and leave a parent over children of one tier.
  const leafSummary = (k: number) => `Leaf ${k}. ${"recorded decision, reason, file path and exact value. ".repeat(160)}`.slice(0, 12000)
  const mergeLimits = { tier_mass_share: 0.35, tier_nudge_tokens: { t1: 4000, t2: 4000, t3: 4000 } }

  await scenario("merge-fires", mergeLimits, async (backend) => {
    let leaves = 0
    let merge: any = null
    for (let n = 40; n <= 400 && !merge; n++) {
      const reply = await sync(backend, "ses_merge", rows(n))
      const fold = reply.fold
      if (!fold) continue
      if (isMerge(fold)) {
        merge = fold
        break
      }
      await commitOf(backend, "ses_merge", fold, leafSummary(leaves))
      leaves++
    }
    check("two leaves are committed before a merge is offered", leaves >= 2, `leaves=${leaves}`)
    check("the merge is offered once the threshold and the share are met", Boolean(merge));
    check("the merge carries trigger economic", merge?.trigger === "economic", `trigger=${merge?.trigger}`)
    if (merge) {
      const done = await commitOf(backend, "ses_merge", merge, "A merged summary of the earlier leaves.")
      check("the merge commits", done.applied === true, JSON.stringify(done).slice(0, 160))
      const status = await backend.call({ version: 2, verb: "status", session: "ses_merge" }, 60_000)
      const blocks: any[] = status.tiers ?? []
      const parent = blocks.find((b) => b.active && Array.isArray(b.children) && b.children.length >= 2)
      const childTiers = parent ? parent.children.map((id: number) => blocks.find((b) => b.id === id)?.tier) : []
      check(
        "the parent has children of one tier",
        Boolean(parent) && childTiers.every((tier: unknown) => tier === childTiers[0]),
        `children=${JSON.stringify(childTiers)}`,
      )
    }
  })

  // The same thresholds with a share the window cannot give: the threshold is met, the
  // share is not, and no merge is offered.
  await scenario("merge-share-unmet", { ...mergeLimits, tier_mass_share: 0.99 }, async (backend) => {
    let leaves = 0
    let mergeOffered = false
    for (let n = 40; n <= 260; n++) {
      const reply = await sync(backend, "ses_share", rows(n))
      const fold = reply.fold
      if (!fold) continue
      if (isMerge(fold)) {
        mergeOffered = true
        break
      }
      await commitOf(backend, "ses_share", fold, leafSummary(leaves))
      leaves++
    }
    check("with the threshold met and the share not, no merge is offered", leaves >= 2 && !mergeOffered, `leaves=${leaves}`)
  })
} finally {
  console.error = oldError
}

if (failures > 0) {
  console.log(`FAIL checks/economic-trigger.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/economic-trigger.ts: every check passed")
