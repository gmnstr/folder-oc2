// Regenerate `rows.json`: the synthetic shape corpus for the row model.
//
// Run: bun checks/fixtures/oc2-v2/make.ts
//
// Every row here is written from the OC2 v2.2.5 schema
// (`packages/opencode/src/v2/session-message.ts`) and from the key sets the live
// database holds (see `README.md` for the counts). No transcript text is copied:
// the strings are placeholders, and only structure, part types, statuses and
// lengths are meant to match the real rows.
//
// `expect` is what `rows::classify` must answer for the row, declared by hand
// from the shape rather than computed from the classifier. `render` is present
// only where the expected string is short enough to state literally; the long
// rows are held to the pre-change rendering by `render-oracle.json` instead.

import { writeFileSync } from "node:fs"
import { join } from "node:path"

type Expect = {
  class: string
  settled: boolean
  foldable: boolean
  carries: boolean
  /** Set where the row is recognised but never foldable or digestible. */
  opaque?: boolean
  /** Media attachments the row carries (images and PDFs). */
  media?: number
  /** Characters of tool output, where the figure is worth pinning. */
  tool_output_chars?: number
  render?: string
}

type FixtureRow = { id: string; type: string; raw: Record<string, unknown>; expect: Expect }

const at = (seq: number) => ({ created: 1_760_000_000_000 + seq, completed: 1_760_000_000_100 + seq })

const user = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: "user",
  raw: { type: "user", text, time: at(1), ...extra },
})

/** A completed tool part with a text output, the shape 399,827 live parts have. */
const toolPart = (id: string, name: string, status: string, input: unknown, extra: Record<string, unknown> = {}) => ({
  type: "tool",
  id,
  name,
  time: at(2),
  state: { status, input, metadata: {}, ...extra },
})

const fixtures: Array<{ name: string; note: string; rows: FixtureRow[] }> = []

fixtures.push({
  name: "user-plain",
  note: "The commonest user row: text and time only.",
  rows: [
    {
      ...user("msg_u1", "Please summarise the open issue."),
      expect: { class: "user", settled: true, foldable: true, carries: false, render: "Please summarise the open issue." },
    },
  ],
})

fixtures.push({
  name: "user-attachments",
  note: "A user row with files and agents: only the file count reaches the rendering.",
  rows: [
    {
      ...user("msg_u2", "Look at these.", { files: [{ type: "file", path: "a.ts" }], agents: { build: { description: "build" } } }),
      expect: { class: "user", settled: true, foldable: true, carries: false, render: "Look at these.\n[files: 1]" },
    },
  ],
})

fixtures.push({
  name: "assistant-text-and-reasoning",
  note: "Text and reasoning parts; both are rendered, in order.",
  rows: [
    {
      id: "msg_a1",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(3),
        content: [
          { type: "text", text: "Reading the file." },
          { type: "reasoning", id: "prt_r1", text: "I should open it first.", time: at(4) },
        ],
      },
      expect: {
        class: "assistant",
        settled: true,
        foldable: true,
        carries: false,
        render: "Reading the file.\nI should open it first.",
      },
    },
  ],
})

fixtures.push({
  name: "tool-streaming",
  note: "A streaming call: `input` is still a partial-JSON string, nothing is parsed yet.",
  rows: [
    {
      id: "msg_a2",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(5),
        content: [{ ...toolPart("call_p", "read", "streaming", '{"path":"a.ts"}'), name: "read" }],
      },
      expect: {
        class: "assistant",
        settled: false,
        foldable: false,
        carries: true,
        render: '[tool read streaming] {"path":"a.ts"}',
      },
    },
  ],
})

fixtures.push({
  name: "tool-running",
  note: "A running call: parsed input, partial content.",
  rows: [
    {
      id: "msg_a3",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(6),
        content: [
          toolPart("call_r", "read", "running", { path: "a.ts" }, { structured: {}, content: [{ type: "text", text: "partial" }] }),
        ],
      },
      expect: {
        class: "assistant",
        settled: false,
        foldable: false,
        carries: true,
        render: '[tool read running] {"path":"a.ts"} [{"text":"partial","type":"text"}]',
      },
    },
  ],
})

fixtures.push({
  name: "tool-completed",
  note: "A completed call with output; the payload the daemon may withhold.",
  rows: [
    {
      id: "msg_a4",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(7),
        content: [
          { type: "text", text: "Done." },
          toolPart("call_c", "read", "completed", { path: "a.ts" }, { content: [{ type: "text", text: "body" }] }),
        ],
      },
      expect: {
        class: "assistant",
        settled: true,
        foldable: true,
        carries: true,
        render: 'Done.\n[tool read completed] {"path":"a.ts"} [{"text":"body","type":"text"}]',
      },
    },
  ],
})

fixtures.push({
  name: "tool-error",
  note: "A failed call: `error` stands where content would.",
  rows: [
    {
      id: "msg_a5",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(8),
        content: [toolPart("call_e", "read", "error", { path: "missing.ts" }, { error: "no such file" })],
      },
      expect: {
        class: "assistant",
        settled: true,
        foldable: true,
        carries: true,
        render: '[tool read error] {"path":"missing.ts"} no such file',
      },
    },
  ],
})

fixtures.push({
  name: "tool-provider-executed",
  note: "A provider-executed call, marked at the schema level (`provider.executed`).",
  rows: [
    {
      id: "msg_a6",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(9),
        content: [
          {
            ...toolPart("call_srv", "web_search", "completed", { query: "q" }, { content: [{ type: "text", text: "hit" }] }),
            provider: { executed: true },
          },
        ],
      },
      expect: {
        class: "assistant",
        settled: true,
        foldable: true,
        carries: true,
        render: '[tool web_search completed] {"query":"q"} [{"text":"hit","type":"text"}]',
      },
    },
  ],
})

fixtures.push({
  name: "tool-executed-flag",
  note: "The same marker as the live rows write it: a part-level `executed` boolean.",
  rows: [
    {
      id: "msg_a7",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(10),
        content: [{ ...toolPart("call_srv2", "web_search", "completed", { query: "q" }), executed: true }],
      },
      expect: { class: "assistant", settled: true, foldable: true, carries: true },
    },
  ],
})

fixtures.push({
  name: "synthetic",
  note: "A synthetic turn; the plugin lowers it like a user message.",
  rows: [
    {
      id: "msg_s1",
      type: "synthetic",
      raw: { type: "synthetic", sessionID: "ses_fixture", text: "Context checkpoint requested." },
      // The pre-model renderer had no `synthetic` arm, so it showed nothing for
      // this row. Kept as the recorded behaviour; giving it a prompt form would
      // move accounting and is a separate change.
      expect: { class: "synthetic", settled: true, foldable: true, carries: false, render: "" },
    },
  ],
})

fixtures.push({
  name: "system",
  note: "A system row with a description and metadata.",
  rows: [
    {
      id: "msg_y1",
      type: "system",
      raw: { type: "system", description: "runtime", metadata: { version: "2.2.5" }, text: "You are a coding agent." },
      expect: { class: "system", settled: true, foldable: true, carries: false, render: "You are a coding agent." },
    },
  ],
})

fixtures.push({
  name: "shell",
  note: "A shell row: `output` is a plain string in v2, so the old fallback JSON-quotes it.",
  rows: [
    {
      id: "msg_h1",
      type: "shell",
      raw: { type: "shell", callID: "call_h1", command: "ls -a", output: "a.ts\nb.ts\n", time: at(11) },
      expect: { class: "shell", settled: true, foldable: true, carries: false, render: '$ ls -a ()\n"a.ts\\nb.ts\\n"' },
    },
  ],
})

fixtures.push({
  name: "compaction",
  note: "A compaction row: reason, status, summary. Opaque: it stands for a window it does not spell out.",
  rows: [
    {
      id: "msg_k1",
      type: "compaction",
      raw: { type: "compaction", reason: "auto", recent: "kept", status: "completed", summary: "Earlier work, condensed.", time: at(12) },
      expect: {
        class: "compaction",
        settled: true,
        foldable: false,
        carries: false,
        opaque: true,
        render: "[checkpoint completed] Earlier work, condensed.",
      },
    },
  ],
})

fixtures.push({
  name: "compaction-native",
  note:
    "A native compaction: the row holds a provider replacement window (`native.messages`) " +
    "of several messages, and may hold an encrypted one with no readable size. Opaque.",
  rows: [
    {
      id: "msg_k2",
      type: "compaction",
      raw: {
        type: "compaction",
        reason: "manual",
        status: "completed",
        summary: "Window replaced.",
        time: at(12),
        native: {
          messages: [
            { role: "user", content: [{ type: "text", text: "first" }] },
            { role: "assistant", content: [{ type: "text", text: "second" }] },
          ],
          encrypted: "b3BhcXVl",
        },
      },
      expect: { class: "compaction", settled: true, foldable: false, carries: false, opaque: true },
    },
    {
      id: "msg_k3",
      type: "compaction",
      raw: { type: "compaction", reason: "auto", status: "streaming", summary: "Half written.", time: at(13) },
      // Only a completed compaction lowers; an incomplete one lowers to nothing,
      // and either way this model cannot read what the row stands for.
      expect: { class: "compaction", settled: true, foldable: false, carries: false, opaque: true },
    },
  ],
})

fixtures.push({
  name: "agent-switched",
  note: "An agent switch: structural, renders to nothing.",
  rows: [
    {
      id: "msg_g1",
      type: "agent-switched",
      raw: { type: "agent-switched", agent: "build", previous: "plan", time: at(13) },
      expect: { class: "agent-switched", settled: true, foldable: true, carries: false, render: "" },
    },
  ],
})

fixtures.push({
  name: "model-switched",
  note: "A model switch: structural, renders to nothing.",
  rows: [
    {
      id: "msg_m1",
      type: "model-switched",
      raw: { type: "model-switched", model: "example/next", previous: "example/prior", time: at(14) },
      expect: { class: "model-switched", settled: true, foldable: true, carries: false, render: "" },
    },
  ],
})

fixtures.push({
  name: "unknown-part",
  note: "An assistant row holding a part type this model does not know: opaque.",
  rows: [
    {
      id: "msg_o1",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(15),
        content: [
          { type: "text", text: "Look:" },
          { type: "image", url: "file:///a.png" },
        ],
      },
      expect: { class: "opaque", settled: true, foldable: false, carries: false },
    },
  ],
})

fixtures.push({
  name: "unknown-status",
  note: "A tool part whose state is unreadable: opaque, and still joined to its result.",
  rows: [
    {
      id: "msg_o2",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(16),
        content: [{ ...toolPart("call_x", "read", "cancelled", { path: "a.ts" }) }],
      },
      // A call whose state cannot be read is not finished as far as this model
      // knows, so it is unsettled as well as opaque.
      expect: { class: "opaque", settled: false, foldable: false, carries: false },
    },
  ],
})

fixtures.push({
  name: "unknown-row",
  note: "A row type this model has never been taught: opaque, carried, never folded.",
  rows: [
    {
      id: "msg_i1",
      type: "mystery",
      raw: { type: "mystery", payload: "?", time: at(17) },
      expect: { class: "opaque", settled: true, foldable: false, carries: false, opaque: true },
    },
  ],
})

fixtures.push({
  name: "idle-skill",
  note:
    "Structural rows that lower to nothing: idle, a location switch and a skill. " +
    "They are named kinds, not opaque ones; none of them carries a message the daemon can read.",
  rows: [
    {
      id: "msg_i2",
      type: "idle",
      raw: { type: "idle", outcome: "stop", time: at(17) },
      expect: { class: "idle", settled: true, foldable: true, carries: false, render: "" },
    },
    {
      id: "msg_i3",
      type: "location-switched",
      raw: { type: "location-switched", location: "b", previous: "a", projectID: "p", subpath: "src", time: at(18) },
      expect: { class: "location-switched", settled: true, foldable: true, carries: false, render: "" },
    },
    {
      id: "msg_i4",
      type: "skill",
      raw: { type: "skill", name: "release-prep", text: "skill note", time: at(18) },
      // The pre-model renderer had no `skill` arm either, so the row showed
      // nothing. The name is kept for a digest to use later; the rendering does
      // not change, because changing it would move accounting.
      expect: { class: "skill", settled: true, foldable: true, carries: false, render: "" },
    },
  ],
})

fixtures.push({
  name: "user-media",
  note:
    "A user row with attachments, two of them media (an image and a PDF). The host bills " +
    "media flat (1,500 per image, 2,000 per PDF), so a byte estimate over the row would overcount it.",
  rows: [
    {
      id: "msg_u3",
      type: "user",
      raw: {
        type: "user",
        text: "What is wrong here?",
        time: at(1),
        files: [
          { type: "file", mime: "image/png", filename: "shot.png", url: "data:image/png;base64,AAAA" },
          { type: "file", mime: "application/pdf", filename: "spec.pdf", url: "data:application/pdf;base64,BBBB" },
          { type: "file", mime: "text/plain", filename: "notes.txt", path: "notes.txt" },
        ],
        skills: [{ name: "review" }],
      },
      expect: {
        class: "user",
        settled: true,
        foldable: true,
        carries: false,
        media: 2,
        render: "What is wrong here?\n[files: 3]\n[skills: 1]",
      },
    },
  ],
})

fixtures.push({
  name: "no-id",
  note: "A row the plugin sent without an id. It stands where it stood; no id is invented.",
  rows: [
    {
      id: "",
      type: "user",
      raw: { type: "user", text: "no id here", time: at(19) },
      expect: { class: "user", settled: true, foldable: true, carries: false, render: "no id here" },
    },
  ],
})

/** One ordinary local tool output at the host's cap: 2,000 lines / 50 KiB. */
const CAPPED_OUTPUT = "x".repeat(50 * 1024)
const cappedContent = [{ type: "text", text: CAPPED_OUTPUT }]
/** The JSON the renderer bills for that content array. */
const cappedChars = JSON.stringify(cappedContent).length

fixtures.push({
  name: "tool-output-50k",
  note:
    "One ordinary local tool output at the host's truncation cap (50 KiB, `core/src/tool-output.ts`). " +
    "About 51,000 characters — already past the daemon's 40,000-character row cap, which is how a " +
    "single ordinary large call blocks a fold on its own.",
  rows: [
    {
      id: "msg_cap",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(21),
        content: [toolPart("call_cap", "read", "completed", { path: "big.log" }, { content: cappedContent })],
      },
      expect: { class: "assistant", settled: true, foldable: true, carries: true, tool_output_chars: cappedChars },
    },
  ],
})

fixtures.push({
  name: "tool-output-200k",
  note:
    "Over the host's cap, so it cannot occur for a local tool: kept as a guard for a tool that " +
    "bypasses truncation (MCP or a plugin tool).",
  rows: [
    {
      id: "msg_big",
      type: "assistant",
      raw: {
        type: "assistant",
        agent: "build",
        model: "example/model",
        time: at(20),
        content: [
          toolPart("call_big", "read", "completed", { path: "big.log" }, {
            content: [{ type: "text", text: "x".repeat(200_000) }],
          }),
        ],
      },
      expect: { class: "assistant", settled: true, foldable: true, carries: true },
    },
  ],
})

fixtures.push({
  name: "legacy-pair",
  note: "The split shape: a call row and a result row, joined by the call id.",
  rows: [
    {
      id: "msg_lc1",
      type: "assistant",
      raw: { type: "assistant", content: [{ type: "tool-call", id: "call_legacy", name: "read" }] },
      expect: { class: "legacy-call", settled: true, foldable: false, carries: false },
    },
    {
      id: "msg_lr1",
      type: "tool",
      raw: { role: "tool", content: [{ type: "tool-result", id: "call_legacy", result: { output: "x" } }] },
      expect: { class: "legacy-result", settled: true, foldable: false, carries: true },
    },
  ],
})

fixtures.push({
  name: "mixed-50",
  note: "Fifty rows in the order a real session writes them: turns, calls, a switch, a compaction.",
  rows: Array.from({ length: 50 }, (_, index) => {
    const id = `msg_mix_${String(index).padStart(2, "0")}`
    switch (index % 10) {
      case 0:
        return {
          ...user(id, `turn ${index} asks for something ordinary.`),
          expect: { class: "user", settled: true, foldable: true, carries: false },
        }
      case 1:
        return {
          id,
          type: "assistant",
          raw: { type: "assistant", agent: "build", model: "example/model", time: at(100 + index), content: [{ type: "text", text: `answer ${index}` }] },
          expect: { class: "assistant", settled: true, foldable: true, carries: false },
        }
      case 2:
        return {
          id,
          type: "assistant",
          raw: {
            type: "assistant",
            agent: "build",
            model: "example/model",
            time: at(100 + index),
            content: [toolPart(`call_mix_${index}`, "read", "completed", { path: `src/${index}.ts` }, { content: [{ type: "text", text: `body ${index}` }] })],
          },
          expect: { class: "assistant", settled: true, foldable: true, carries: true },
        }
      case 3:
        return {
          id,
          type: "assistant",
          raw: { type: "assistant", agent: "build", model: "example/model", time: at(100 + index), content: [{ type: "reasoning", id: `prt_${index}`, text: `thinking ${index}`, time: at(100 + index) }] },
          expect: { class: "assistant", settled: true, foldable: true, carries: false },
        }
      case 4:
        return {
          id,
          type: "synthetic",
          raw: { type: "synthetic", sessionID: "ses_fixture", text: `notice ${index}` },
          expect: { class: "synthetic", settled: true, foldable: true, carries: false },
        }
      case 5:
        return {
          id,
          type: "assistant",
          raw: { type: "assistant", agent: "build", model: "example/model", time: at(100 + index), content: [toolPart(`call_run_${index}`, "bash", "running", { command: "sleep 1" })] },
          expect: { class: "assistant", settled: false, foldable: false, carries: true },
        }
      case 6:
        return {
          id,
          type: "system",
          raw: { type: "system", text: `system ${index}`, time: at(100 + index) },
          expect: { class: "system", settled: true, foldable: true, carries: false },
        }
      case 7:
        return {
          id,
          type: "assistant",
          raw: { type: "assistant", content: [{ type: "tool-call", id: `call_split_${index}`, name: "read" }] },
          expect: { class: "legacy-call", settled: true, foldable: false, carries: false },
        }
      case 8:
        return {
          id,
          type: "tool",
          raw: { type: "tool", content: [{ type: "tool-result", id: `call_split_${index - 1}`, result: { output: "y" } }] },
          expect: { class: "legacy-result", settled: true, foldable: false, carries: true },
        }
      default:
        return {
          id,
          type: "compaction",
          raw: { type: "compaction", reason: "auto", status: "completed", summary: `summary ${index}`, time: at(100 + index) },
          expect: { class: "compaction", settled: true, foldable: false, carries: false, opaque: true },
        }
    }
  }) as FixtureRow[],
})

const file = {
  note:
    "Synthetic OC2 v2.2.5 rows for `project/src/rows.rs`. Shapes come from the schema and " +
    "the live key sets recorded in README.md; all text is placeholder. `expect` is declared " +
    "from the shape, never computed from the classifier. `render` is omitted where the " +
    "rendering is long; `render-oracle.json` holds those, captured from the pre-model binary.",
  fixtures,
}

writeFileSync(join(import.meta.dir, "rows.json"), `${JSON.stringify(file, null, 2)}\n`)
console.log(`wrote ${fixtures.length} fixtures, ${fixtures.reduce((n, f) => n + f.rows.length, 0)} rows`)
