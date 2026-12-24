// Economic-trigger checks over the real `folder-oc2d` daemon.
//
// Run: bun checks/economic-trigger.ts
//
// A fold is due by token mass even while the projection is far under the pressure
// band, once the eligible history reaches `fold_range_tokens`. The settings are the
// operator's profile, project/profiles/bili.json, with the economic keys stated here.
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

const ROOT = join(import.meta.dir, "..")
const BIN = join(ROOT, "project", "target", "debug", "folder-oc2d")
const BILI = JSON.parse(readFileSync(join(ROOT, "project", "profiles", "bili.json"), "utf8"))
const SHIPPED = JSON.parse(readFileSync(join(ROOT, "project", "settings-v3.json"), "utf8"))

// Bounded: a hung daemon is a named failure, not a stalled sweep.
const WATCHDOG_MS = 300_000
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
    ...BILI,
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
  const backend = new Backend(BIN, dir, settingsPath)
  try {
    await body(backend, settings)
  } finally {
    await backend.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

const oldError = console.error
try {
  console.error = () => {}

  // Under the range: nothing is offered. Eligible mass is about 16 000 - 8 000 = 8 000.
  await scenario("under", {}, async (backend) => {
    const reply = await sync(backend, "ses_under", rows(40))
    check("under 20K eligible, nothing is offered", !reply.fold, `tokens=${reply.tokens}`)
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
  const shippedBackend = new Backend(BIN, shippedDir, shippedPath)
  try {
    const reply = await sync(shippedBackend, "ses_shipped", rows(150))
    check("with project/settings-v3.json, nothing is offered under the band", !reply.fold && (SHIPPED.fold_range_tokens ?? 0) === 0, `tokens=${reply.tokens}`)
  } finally {
    await shippedBackend.stop()
    rmSync(shippedDir, { recursive: true, force: true })
  }

  // Merges need both the tier threshold and the mass share. A share the window cannot
  // reach means no merge is ever due, whatever the thresholds say.
  await scenario("merge-share", { tier_mass_share: 1, tier_nudge_tokens: { t1: 1, t2: 1, t3: 1 } }, async (backend) => {
    const first = await sync(backend, "ses_merge", rows(150))
    check("an unreachable mass share still lets a leaf fold through", Boolean(first.fold) && first.fold?.trigger === "economic")
  })
} finally {
  console.error = oldError
}

if (failures > 0) {
  console.log(`FAIL checks/economic-trigger.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/economic-trigger.ts: every check passed")
