/**
 * Generate `plugin/checkpoint-text.ts` from `protocol/checkpoint-envelope.txt`.
 *
 *   bun tools/envelope-text.ts          # write the module
 *   bun tools/envelope-text.ts --check  # fail when the module is stale
 *
 * The text file is the one definition of the checkpoint wording. The daemon reads
 * the same file with `include_str!` (`project/src/main.rs`), so the renderer and the
 * accountant are generated from, or read, the same bytes. Editing the wording means
 * editing the text file and re-running this generator; `--check` is what makes a
 * forgotten re-run fail instead of drifting.
 */

import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const root = dirname(import.meta.dir)
const source = join(root, "protocol", "checkpoint-envelope.txt")
const target = join(root, "plugin", "checkpoint-text.ts")

/** The notice head: what a record is, in four lines, with `{handle}` on the last. */
const HEAD_LINES = 4
/** The retrieval guidance: what `fold_expand` answers for this handle. */
const GUIDANCE_LINES = 5

function fail(message: string): never {
  process.stderr.write(`checkpoint text: ${message}\n`)
  process.exit(1)
}

function list(lines: ReadonlyArray<string>): string {
  return lines.map((line) => `  ${JSON.stringify(line)},`).join("\n")
}

const text = readFileSync(source, "utf8")
if (text.includes("\r")) fail("protocol/checkpoint-envelope.txt contains CR; the envelope is LF only")
if (text.endsWith("\n")) fail("protocol/checkpoint-envelope.txt ends with a newline; the envelope has none")
const all = text.split("\n")
if (all.some((line) => line.length === 0)) {
  fail(`protocol/checkpoint-envelope.txt has an empty line; the envelope is ${HEAD_LINES + GUIDANCE_LINES} non-empty lines`)
}
if (all.length !== HEAD_LINES + GUIDANCE_LINES) {
  fail(`protocol/checkpoint-envelope.txt has ${all.length} lines; the envelope is ${HEAD_LINES} head and ${GUIDANCE_LINES} guidance lines`)
}
const head = all.slice(0, HEAD_LINES)
const guidance = all.slice(HEAD_LINES)
const placeholders = head.join("\n").split("{handle}").length - 1
if (placeholders !== 1) fail(`the head must name {handle} exactly once; it names it ${placeholders} times`)

const generated =
  "/**\n" +
  " * The checkpoint wording, generated from `protocol/checkpoint-envelope.txt`.\n" +
  " *\n" +
  " * That file is the one definition: the daemon reads it with `include_str!`, and this\n" +
  " * module is generated from it by `bun tools/envelope-text.ts`, so neither side can\n" +
  " * drift without `--check` failing. Edit the text file and regenerate; never edit\n" +
  " * this module.\n" +
  " */\n" +
  "\n" +
  "/** The notice head: what a record is, in four lines, with `{handle}` on the last. */\n" +
  "export const CHECKPOINT_HEAD = [\n" +
  list(head) +
  "\n" +
  '].join("\\n")\n' +
  "\n" +
  "/**\n" +
  " * The retrieval guidance: what `fold_expand` answers for this handle.\n" +
  " *\n" +
  " * A policy key `shared_guidance = 1` moves this paragraph out of every block\n" +
  " * envelope and places it once per projection, so the bytes stay one definition\n" +
  " * while only the placement changes.\n" +
  " */\n" +
  "export const CHECKPOINT_GUIDANCE = [\n" +
  list(guidance) +
  "\n" +
  '].join("\\n")\n'

const current = (() => {
  try {
    return readFileSync(target, "utf8")
  } catch {
    return ""
  }
})()

if (process.argv.includes("--check")) {
  if (current !== generated) {
    fail(
      "plugin/checkpoint-text.ts is not what protocol/checkpoint-envelope.txt says; run `bun tools/envelope-text.ts`",
    )
  }
  process.stdout.write(
    `checkpoint text is current: ${head.join("\n").length} head chars with {handle}, ${guidance.join("\n").length} guidance chars\n`,
  )
} else {
  writeFileSync(target, generated)
  process.stdout.write(
    `wrote plugin/checkpoint-text.ts: ${head.join("\n").length} head chars with {handle}, ${guidance.join("\n").length} guidance chars\n`,
  )
}
