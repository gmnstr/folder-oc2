# Host 2.5.1 tool-result capture

Captured from a real OpenCode host request (unpaid localhost stub model, no live
provider call) on 2026-12-26 with:

- binary: `/app/dist/opencode-linux-x64/bin/opencode`
- version: `opencode v2.5.1`
- binary sha256: `9ed22fffcbc0d891610bccea96f0267bf3c7ebe895c60ca405db7483e940fb36`
- capture: `hook-host-2.5.1-tool-result.jsonl` is one `context` hook event received
  after three parallel tool calls completed in one turn.

The tool plugin returned three completed tool results in one turn:

1. `capture_small`: 16-character text (`small-body-12345`). The host delivered it as
   `result: { "type": "text", "value": "small-body-12345" }`.
2. `capture_text_large`: 50,000-character single-line text (below the host's 51,200
   byte cut). The host delivered it as `result: { "type": "text", "value": "T…" }`.
3. `capture_large`: 60,000-character single-line text. The host truncated it to a
   pair: `result: { "type": "content", "value": [ { "type": "text", "text": <51,200
   chars> }, { "type": "text", "text": <236-char note> } ] }`. The 236-character
   note is `[showing lines 1-1 of 1 (last line cut); full output saved to
   <path>]`; the path was long enough in this capture for the note to be exactly
   236 characters.

The three tool results share one assistant message's call IDs and arrive as
id-less `role: "tool"` messages, in parallel-call order (`toolu_small`,
`toolu_text_large`, `toolu_large`).
