// Survey the live OC2 store for the shapes `project/src/rows.rs` models.
//
// Run: bun checks/fixtures/oc2-v2/capture.ts <opencode-db>
//
// Read-only: opens the database with `readonly: true` and never writes to it.
// Redacted: every string is replaced by its length before anything leaves this
// process, so the output holds structure, part types, statuses and lengths — no
// transcript text. The file is written under /tmp/work and must never be copied
// into version control; only the counts in README.md are recorded there.
//
// The store is the live one this container hosts. It is not part of the
// repository and is not needed to run the checks: the synthetic corpus in
// `rows.json` is what the tests read.

import { Database } from "bun:sqlite"

const DB = process.argv[2]
if (!DB) {
  console.error("usage: bun checks/fixtures/oc2-v2/capture.ts <opencode-db>")
  process.exit(2)
}
const OUT_DIR = "/tmp/work/oc2-v2"
const OUT = `${OUT_DIR}/shapes.json`

/** Replace every string with its length; keep every key, type and container length. */
function redact(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return { str_len: value.length }
  if (typeof value === "number") return { num: true }
  if (typeof value === "boolean") return { bool: value }
  if (value === null) return null
  if (Array.isArray(value)) {
    return { array_len: value.length, first: value.length > 0 && depth < 6 ? redact(value[0], depth + 1) : null }
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = redact((value as Record<string, unknown>)[key], depth + 1)
    }
    return out
  }
  return { unknown_type: typeof value }
}

const db = new Database(DB, { readonly: true })

const bucket = <T>(map: Map<string, number>, key: T) => {
  const k = String(key)
  map.set(k, (map.get(k) ?? 0) + 1)
}

const counts = new Map<string, number>()
const maxBytes = new Map<string, number>()
const keySets = new Map<string, Map<string, number>>()
const partTypes = new Map<string, number>()
const partKeys = new Map<string, Map<string, number>>()
const toolStatuses = new Map<string, number>()
const toolStateKeys = new Map<string, Map<string, number>>()
const exemplars = new Map<string, unknown>()

// A deterministic 1-in-97 sample: enough to enumerate key sets, small enough to
// hold one row at a time. Structural counts are taken from the whole table below.
const rows = db
  .query("select rowid as rid, type, data from session_message where rowid % 97 = 0")
  .iterate() as Iterable<{ rid: number; type: string; data: string }>

for (const row of rows) {
  const type = String(row.type)
  const parsed = JSON.parse(row.data) as Record<string, unknown>
  const keys = keySets.get(type) ?? new Map<string, number>()
  bucket(keys, Object.keys(parsed).sort().join(","))
  keySets.set(type, keys)

  if (!exemplars.has(type)) exemplars.set(type, redact(parsed))

  const content = parsed.content
  if (Array.isArray(content)) {
    for (const part of content) {
      if (part === null || typeof part !== "object") continue
      const partType = String((part as Record<string, unknown>).type ?? "")
      bucket(partTypes, partType)
      const pKeys = partKeys.get(partType) ?? new Map<string, number>()
      bucket(pKeys, Object.keys(part as Record<string, unknown>).sort().join(","))
      partKeys.set(partType, pKeys)
      const state = (part as Record<string, unknown>).state
      if (partType === "tool" && state && typeof state === "object") {
        const s = state as Record<string, unknown>
        bucket(toolStatuses, String(s.status ?? ""))
        const sKeys = toolStateKeys.get(String(s.status ?? "")) ?? new Map<string, number>()
        bucket(sKeys, Object.keys(s).sort().join(","))
        toolStateKeys.set(String(s.status ?? ""), sKeys)
      }
    }
  }
}

// Whole-table counts and size classes (cheap: no row data crosses the boundary).
for (const row of db.query("select type, count(*) as n, max(length(data)) as max_bytes from session_message group by type").iterate() as Iterable<{ type: string; n: number; max_bytes: number }>) {
  counts.set(String(row.type), Number(row.n))
  maxBytes.set(String(row.type), Number(row.max_bytes))
}

// An opaque census: which rows would `rows::classify` read as unreadable, and
// why. The rules are the model's own lists, restated here so the census can be
// taken in one SQL pass; a bucket outside them is a row the model does not know.
const KNOWN_ROWS = ["assistant", "user", "system", "synthetic", "shell", "compaction", "agent-switched", "model-switched", "idle", "location-switched", "skill"]
const KNOWN_PARTS = ["text", "reasoning", "tool", "tool-call", "tool-result"]
const KNOWN_STATUS = ["streaming", "running", "completed", "error"]
const quoted = KNOWN_ROWS.map((type) => `'${type}'`).join(", ")
const opaqueReasons = new Map<string, number>()
const collect = (reason: string, n: number) => opaqueReasons.set(reason, (opaqueReasons.get(reason) ?? 0) + Number(n))

for (const row of db.query(`select type, count(*) as n from session_message where type not in (${quoted}) group by type`).iterate() as Iterable<{ type: string; n: number }>) {
  collect(`row type "${row.type}"`, row.n)
}
collect("compaction row (opaque by design: lower to a provider window)", counts.get("compaction") ?? 0)
for (const row of db.query("select json_type(m.data, '$.content') as kind, count(*) as n from session_message m where m.type = 'assistant' group by kind").iterate() as Iterable<{ kind: string | null; n: number }>) {
  if (row.kind !== "array") collect(`assistant row whose content is ${row.kind ?? "absent"}`, row.n)
}
for (const row of db.query("select json_extract(p.value, '$.type') as t, count(*) as n from session_message m, json_each(m.data, '$.content') p where m.type = 'assistant' group by t").iterate() as Iterable<{ t: string | null; n: number }>) {
  if (!KNOWN_PARTS.includes(String(row.t))) collect(`assistant part type ${row.t === null ? "absent" : `"${row.t}"`}`, row.n)
}
for (const row of db.query("select json_extract(p.value, '$.state.status') as s, count(*) as n from session_message m, json_each(m.data, '$.content') p where m.type = 'assistant' and json_extract(p.value, '$.type') = 'tool' group by s").iterate() as Iterable<{ s: string | null; n: number }>) {
  if (!KNOWN_STATUS.includes(String(row.s))) collect(`tool status ${row.s === null ? "absent" : `"${row.s}"`}`, row.n)
}

// Up to 200 unreadable rows, redacted: the bucket they fall in and the keys they
// carry, so the shapes can be checked against the model by eye.
const spot: Array<{ reason: string; keys: string[] }> = []
const unknownRows = db
  .query(
    `select m.type as type, m.data as data from session_message m where m.type not in (${quoted})
       or (m.type = 'assistant' and json_type(m.data, '$.content') <> 'array')
       or exists (select 1 from json_each(m.data, '$.content') p where json_extract(p.value, '$.type') not in (${KNOWN_PARTS.map((t) => `'${t}'`).join(", ")}))
       or exists (select 1 from json_each(m.data, '$.content') p where json_extract(p.value, '$.type') = 'tool' and json_extract(p.value, '$.state.status') not in (${KNOWN_STATUS.map((s) => `'${s}'`).join(", ")}))
     limit 200`,
  )
  .iterate() as Iterable<{ type: string; data: string }>
for (const row of unknownRows) {
  const parsed = JSON.parse(row.data) as Record<string, unknown>
  const reasons: string[] = []
  if (!KNOWN_ROWS.includes(String(row.type))) reasons.push(`row type "${row.type}"`)
  const content = parsed.content
  if (String(row.type) === "assistant" && !Array.isArray(content)) reasons.push("content is not an array")
  for (const part of Array.isArray(content) ? (content as Array<Record<string, unknown>>) : []) {
    const partType = String(part?.type ?? "")
    if (!KNOWN_PARTS.includes(partType)) reasons.push(`part type "${partType}"`)
    const status = String((part?.state as Record<string, unknown> | undefined)?.status ?? "")
    if (partType === "tool" && !KNOWN_STATUS.includes(status)) reasons.push(`tool status "${status}"`)
  }
  spot.push({ reason: [...new Set(reasons)].join("; "), keys: Object.keys(parsed).sort() })
}

const sorted = (map: Map<string, number>) => Object.fromEntries([...map.entries()].sort((a, b) => b[1] - a[1]))
const sortedKeys = (map: Map<string, Map<string, number>>) =>
  Object.fromEntries([...map.entries()].sort((a, b) => b[1].size - a[1].size).map(([k, v]) => [k, sorted(v)]))

const report = {
  source: "session_message (structure only; every string replaced by its length)",
  sampled_every: 97,
  row_counts: sorted(counts),
  max_data_bytes: sorted(maxBytes),
  top_level_key_sets: sortedKeys(keySets),
  part_types: sorted(partTypes),
  part_key_sets: sortedKeys(partKeys),
  tool_statuses: sorted(toolStatuses),
  tool_state_key_sets: sortedKeys(toolStateKeys),
  opaque_census: sorted(opaqueReasons),
  opaque_spot_check: spot,
  exemplars: Object.fromEntries(exemplars),
}

db.close()

mkdirp(OUT_DIR)
await Bun.write(OUT, `${JSON.stringify(report, null, 2)}\n`)
console.log(`wrote ${OUT}`)
console.log(`rows: ${[...counts.values()].reduce((a, b) => a + b, 0)}`)
console.log(`types: ${Object.entries(sorted(counts)).map(([k, v]) => `${k}=${v}`).join(" ")}`)
console.log(`part types: ${Object.entries(sorted(partTypes)).map(([k, v]) => `${k}=${v}`).join(" ")}`)
console.log(`tool statuses (sampled): ${Object.entries(sorted(toolStatuses)).map(([k, v]) => `${k}=${v}`).join(" ")}`)
console.log(`opaque census: ${Object.entries(sorted(opaqueReasons)).map(([k, v]) => `${k}=${v}`).join(" ")}`)
console.log(`opaque spot check: ${spot.length} rows; reasons: ${Object.entries(sorted(spot.reduce((map, entry) => { bucket(map, entry.reason); return map }, new Map<string, number>()))).map(([k, v]) => `${k}=${v}`).join(" ") || "none"}`)

function mkdirp(dir: string) {
  const { mkdirSync } = require("node:fs") as typeof import("node:fs")
  mkdirSync(dir, { recursive: true })
}
