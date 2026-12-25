// Interaction checks over the raw.json of live runs: bun bin/interactions.ts [--output-limit N] <raw.json>...
// Safety: reads the named files and prints; writes nothing, no network.
import { readFileSync } from "node:fs"
import { checkLiveRaw } from "../src/interactions"

const args = process.argv.slice(2)
let limit = 8000
if (args[0] === "--output-limit") { limit = Number(args[1]); args.splice(0, 2) }
if (args.length === 0 || !Number.isFinite(limit)) { console.error("usage: bun bin/interactions.ts [--output-limit N] <raw.json>..."); process.exit(2) }
for (const file of args) {
  const raw = JSON.parse(readFileSync(file, "utf8"))
  for (const [id, r] of Object.entries(checkLiveRaw(raw, limit))) {
    console.log(`${raw.run_id}\t${id}\t${r.value === null ? "n/a" : r.ok ? "ok" : "NOT OK"}\t${r.value === null ? "" : Math.round(r.value * 1000) / 1000}`)
  }
}
