/**
 * WP16 fixture corpus builder.
 *
 * The soak protocol replays *frozen* corpus exports; the lab has no permission
 * to export live session text, so the harness ships a four-session fixture
 * corpus instead: one session per stratum D9 recommends keeping
 * (long-with-tools, overflow-boundary, tool-heavy, compaction-adjacent).
 *
 * Row shape is exactly the export shape — `{ seq, id, type, raw }` with `raw` an
 * OC2 message — so swapping in the real export
 * (`bun reports/quality-corpus.ts --export ids.txt out/`) changes only the
 * manifest pins, not the driver, the analyser or the assertions.
 *
 * This file is the generator, not a test. It exists so the fixtures can be
 * re-derived and audited. `corpus-manifest.json` pins the bytes it produced, and
 * the harness fails if a fixture no longer matches its pin.
 *
 * Run: bun checks/fixtures/soak/build.ts
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { sha256 } from "../../../reports/soak-rows"

const HERE = import.meta.dir
const CORPUS = join(HERE, "corpus")

interface Part {
  type: string
  [key: string]: unknown
}

interface Message {
  id: string
  role: string
  content: Part[]
}

function text(value: string): Part {
  return { type: "text", text: value }
}

function call(id: string, name: string, input: Record<string, unknown>): Part {
  return { type: "tool-call", id, name, input }
}

function result(id: string, name: string, value: unknown): Part {
  return { type: "tool-result", id, name, result: value }
}

function row(seq: number, message: Message): { seq: number; id: string; type: string; raw: Message } {
  return { seq, id: message.id, type: "message", raw: message }
}

/** Filler that renders to a known character count without being repetitive noise. */
function prose(seedText: string, chars: number): string {
  const sentence = `${seedText} `
  return sentence.repeat(Math.max(1, Math.ceil(chars / sentence.length))).slice(0, chars)
}

interface Fixture {
  readonly session: string
  readonly stratum: string
  readonly rows: ReadonlyArray<unknown>
}

function longWithTools(): Fixture {
  const rows: unknown[] = []
  let seq = 0
  for (let turn = 1; turn <= 12; turn++) {
    rows.push(
      row(++seq, {
        id: `msg_u${turn}`,
        role: "user",
        content: [text(`Turn ${turn}: ${prose("please inspect the repository layout and report what changed", 120 + turn * 40)}`)],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}a`,
        role: "assistant",
        content: [
          text(`Looking at turn ${turn}.`),
          call(`call_${turn}_1`, "glob", { pattern: turn % 2 === 0 ? "**/*.ts" : "**/*.rs", limit: 20 }),
        ],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_t${turn}`,
        role: "tool",
        content: [result(`call_${turn}_1`, "glob", { files: ["a.ts", "b.ts", "c.ts"], note: prose("matched", 300 + turn * 60) })],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}b`,
        role: "assistant",
        content: [text(`Turn ${turn} found three files. ${prose("summary", 200 + turn * 50)}`)],
      }),
    )
  }
  return { session: "ses_soak_long_tools", stratum: "long-with-tools", rows }
}

function overflowBoundary(): Fixture {
  const rows: unknown[] = []
  let seq = 0
  for (let turn = 1; turn <= 8; turn++) {
    rows.push(
      row(++seq, {
        id: `msg_u${turn}`,
        role: "user",
        content: [text(`Turn ${turn}: ${prose("append this block of incident notes to the running record", 2600)}`)],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}a`,
        role: "assistant",
        content: [text("Recording."), call(`call_${turn}_1`, "read", { path: `/notes/${turn}.md` })],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_t${turn}`,
        role: "tool",
        content: [result(`call_${turn}_1`, "read", { text: prose("note", 3400) })],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}b`,
        role: "assistant",
        content: [text(`Turn ${turn} recorded.`)],
      }),
    )
  }
  return { session: "ses_soak_overflow", stratum: "overflow-boundary", rows }
}

function toolHeavy(): Fixture {
  const rows: unknown[] = []
  let seq = 0
  for (let turn = 1; turn <= 6; turn++) {
    rows.push(
      row(++seq, {
        id: `msg_u${turn}`,
        role: "user",
        content: [text(`Turn ${turn}: gather three views of the failing build.`)],
      }),
    )
    for (let callIndex = 1; callIndex <= 3; callIndex++) {
      rows.push(
        row(++seq, {
          id: `msg_a${turn}c${callIndex}`,
          role: "assistant",
          content: [
            text(callIndex === 1 ? `Starting turn ${turn}.` : `Next view ${callIndex}.`),
            call(`call_${turn}_${callIndex}`, "bash", { command: `echo view-${callIndex}`, turn }),
          ],
        }),
      )
      rows.push(
        row(++seq, {
          id: `msg_t${turn}_${callIndex}`,
          role: "tool",
          content: [
            result(`call_${turn}_${callIndex}`, "bash", {
              exit: 0,
              output: prose(`view ${callIndex} of the build log`, 2400 + callIndex * 200),
            }),
          ],
        }),
      )
    }
    rows.push(
      row(++seq, {
        id: `msg_a${turn}z`,
        role: "assistant",
        content: [text(`Turn ${turn} gathered all three views.`)],
      }),
    )
  }
  return { session: "ses_soak_toolheavy", stratum: "tool-heavy", rows }
}

function compactionAdjacent(): Fixture {
  const rows: unknown[] = []
  let seq = 0
  for (let turn = 1; turn <= 16; turn++) {
    rows.push(
      row(++seq, {
        id: `msg_u${turn}`,
        role: "user",
        content: [text(`Turn ${turn}: continue the migration checklist. ${prose("checklist item", 700)}`)],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}a`,
        role: "assistant",
        content: [
          text(`Checklist turn ${turn}.`),
          call(`call_${turn}_1`, "edit", { path: `/migration/${turn}.md`, content: prose("edit", 900) }),
        ],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_t${turn}`,
        role: "tool",
        content: [result(`call_${turn}_1`, "edit", { ok: true, bytes: 900 })],
      }),
    )
    rows.push(
      row(++seq, {
        id: `msg_a${turn}b`,
        role: "assistant",
        content: [text(`Turn ${turn} done. ${prose("state", 500)}`)],
      }),
    )
  }
  return { session: "ses_soak_compaction", stratum: "compaction-adjacent", rows }
}

function renderedChars(message: Message): number {
  const content = Array.isArray(message.content) ? message.content : []
  let total = 0
  for (const part of content) {
    if (part.type === "text") total += String(part.text ?? "").length
    else if (part.type === "tool-call") total += 8 + String(part.name ?? "").length + JSON.stringify(part.input ?? {}).length
    else if (part.type === "tool-result") total += 8 + String(part.name ?? "").length + JSON.stringify(part.result ?? {}).length
  }
  return total
}

function periodFor(seed: number, name: string): string {
  // Deterministic, recorded, not cryptographic: the point is that the order is
  // fixed before the run and identical across re-executions.
  const digest = sha256(`${seed}:${name}`)
  return Number.parseInt(digest.slice(0, 2), 16) % 2 === 0 ? "baseline_first" : "candidate_first"
}

const fixtures = [longWithTools(), overflowBoundary(), toolHeavy(), compactionAdjacent()]

mkdirSync(CORPUS, { recursive: true })

const sessions = fixtures.map((fixture) => {
  const text = fixture.rows.map((item) => JSON.stringify(item)).join("\n") + "\n"
  writeFileSync(join(CORPUS, `${fixture.session}.jsonl`), text)
  const raw = fixture.rows as ReadonlyArray<{ raw: Message }>
  return {
    session: fixture.session,
    file: `corpus/${fixture.session}.jsonl`,
    sha256: sha256(text),
    rows: fixture.rows.length,
    turns: raw.filter((item) => item.raw.role === "user").length,
    stratum: fixture.stratum,
    chars: raw.reduce((sum, item) => sum + renderedChars(item.raw), 0),
  }
})

const seed = 20261111
const manifest = {
  schema: "acp-oc2-quality-corpus/v1",
  db: "checks/fixtures/soak (synthetic — no live DB was read)",
  table: "session_message",
  row_shape: "{ seq, id, type, raw }",
  renderer: "reports/2026-11-10-settings-pilot.ts renderedChars",
  note: "Fixture corpus for WP16 negative controls. Operator's D9 export replaces this file-for-file; only the pins change.",
  sessions,
  totals: { sessions: sessions.length, rows: sessions.reduce((sum, item) => sum + item.rows, 0) },
}
writeFileSync(join(HERE, "corpus-manifest.json"), JSON.stringify(manifest, null, 2) + "\n")

const pairs = sessions.map((item) => {
  const period = periodFor(seed, item.session)
  return {
    pair: `${item.session}@${seed}`,
    session: item.session,
    seed,
    order: period === "baseline_first" ? ["baseline", "candidate"] : ["candidate", "baseline"],
  }
})
const pairPlan = {
  schema: "acp-oc2-soak-pairs/v1",
  seed,
  model: { name: "soak-stub", kind: "bounded" },
  gate: "estimate",
  budget: 120000,
  note: "Frozen pair order. The seed is recorded so an operator can reproduce the shuffle without trusting this file's content.",
  pairs,
}
writeFileSync(join(HERE, "pairs.json"), JSON.stringify(pairPlan, null, 2) + "\n")

for (const item of sessions) {
  console.log(`${item.session}\t${item.rows}\t${item.chars}\t${item.stratum}\t${item.sha256.slice(0, 12)}`)
}
console.log(`manifest\t${join(HERE, "corpus-manifest.json")}`)
console.log(`pairs\t${join(HERE, "pairs.json")}`)
