// Drive one recorded session through acp-oc2d and report aggregates only.
//
// The harness never prints, stores or forwards transcript text: the rows come from
// a file, go to the daemon, and every number below is a count or a size. Tool
// commands in the trace are never executed — they are bytes in a row.
//
// Usage: bun pilot.ts <trace.json> <settings.json> <stateDir> <limit> <label>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";

const [tracePath, settingsPath, stateDir, limitArg, label] = process.argv.slice(2);
if (!tracePath || !settingsPath || !stateDir || !limitArg) {
  console.error("usage: bun pilot.ts <trace.json> <settings.json> <stateDir> <limit> [label]");
  process.exit(2);
}

const limit = Number(limitArg);
const session = "pilot";
const bin = `${import.meta.dir}/../acp-verify-303651/acp-oc2/project/target/debug/acp-oc2d`;

const traceBytes = readFileSync(tracePath);
const traceHash = createHash("sha256").update(traceBytes).digest("hex");
const settingsBytes = readFileSync(settingsPath);
const settingsHash = createHash("sha256").update(settingsBytes).digest("hex");
const rows = JSON.parse(traceBytes.toString()) as Array<{ id: string; type: string; raw: any }>;

rmSync(stateDir, { recursive: true, force: true });
mkdirSync(stateDir, { recursive: true });

const child = Bun.spawn([bin, stateDir, "--settings", settingsPath], {
  stdin: "pipe",
  stdout: "pipe",
  stderr: "pipe",
});

const writer = child.stdin as import("bun").FileSink;
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader();
const decoder = new TextDecoder();
let buffered = "";
const stderrChunks: string[] = [];
void (async () => {
  const err = (child.stderr as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await err.read();
    if (done) break;
    stderrChunks.push(decoder.decode(value));
  }
})();

async function line(): Promise<string> {
  for (;;) {
    const index = buffered.indexOf("\n");
    if (index >= 0) {
      const out = buffered.slice(0, index);
      buffered = buffered.slice(index + 1);
      return out;
    }
    const { done, value } = await reader.read();
    if (done) throw new Error("the daemon closed its output");
    buffered += decoder.decode(value);
  }
}

const latencies: number[] = [];
let requests = 0;
const wallStart = performance.now();

async function call(request: Record<string, unknown>): Promise<any> {
  const started = performance.now();
  writer.write(`${JSON.stringify(request)}\n`);
  await writer.flush();
  const text = await line();
  requests += 1;
  latencies.push(performance.now() - started);
  return JSON.parse(text);
}

function percentile(values: number[], share: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1);
  return Math.round(sorted[index]! * 10) / 10;
}

/** Characters `render` will produce for this row, so `measured` describes the
 * request rather than the JSON around it. */
function renderedChars(raw: any): number {
  if (raw?.type === "user") return String(raw.text ?? "").length;
  if (raw?.type === "system") return String(raw.text ?? "").length;
  if (!Array.isArray(raw?.content)) return String(raw.text ?? "").length;
  let chars = 0;
  for (const part of raw.content) {
    if (part?.type === "text" || part?.type === "reasoning") chars += String(part.text ?? "").length;
    else if (part?.type === "tool") {
      chars += 8 + String(part.name ?? "").length + String(part.state?.status ?? "").length;
      chars += JSON.stringify(part.state?.input ?? null).length;
      chars += String(part.state?.content ?? part.state?.error ?? "").length;
    }
  }
  return chars;
}

/** A summary that is honest about being synthetic: filler sized well under the
 * bound and proportional to what it replaces, so a fold is a net reduction. */
function placeholder(bound: number, replaces: number): string {
  const room = Math.max(1, bound - 8);
  const tokens = Math.max(1, Math.min(room, Math.max(40, Math.round(replaces * 0.2))));
  const filler = "The folded rows are summarised here in condensed form. ";
  const want = tokens * 4;
  let text = "";
  while (text.length < want) text += filler;
  return text.slice(0, want).trimEnd();
}

const metrics = {
  label: label ?? "pilot",
  session,
  limit,
  turns: 0,
  rowsForwarded: 0,
  toolParts: 0,
  requests: 0,
  proposals: 0,
  rollupProposals: 0,
  commits: 0,
  accepted: 0,
  refused: 0,
  omitted: 0,
  splits: 0,
  unsafe: 0,
  failed: 0,
  maxTokens: 0,
  worstDispatch: "safe",
  firstFoldTurn: 0,
  lastFoldTurn: 0,
  foldTurns: [] as number[],
  tokensByTurn: [] as number[],
  foldStates: {} as Record<string, number>,
  notes: {} as Record<string, number>,
  sumReplaced: 0,
  sumSummaryTokens: 0,
  errors: [] as string[],
};

try {
  let cursor = 0;
  while (cursor < rows.length) {
    if (rows[cursor]!.type !== "user") {
      cursor += 1;
      continue;
    }
    cursor += 1;
    while (cursor < rows.length && rows[cursor]!.type !== "user") cursor += 1;
    const forwarded = rows.slice(0, cursor);
    metrics.turns += 1;

    let chars = 0;
    let tools = 0;
    for (const row of forwarded) {
      chars += renderedChars(row.raw);
      if (Array.isArray(row.raw?.content)) {
        for (const part of row.raw.content) if (part?.type === "tool") tools += 1;
      }
    }
    metrics.rowsForwarded = forwarded.length;
    metrics.toolParts = tools;

    const reply = await call({
      op: "sync",
      session,
      limit,
      rows: forwarded,
      measured: { chars, tokens: Math.ceil(chars / 4), messages: forwarded.length },
    });

    if (reply.op !== "ok") {
      metrics.failed += 1;
      if (metrics.errors.length < 12) metrics.errors.push(String(reply.kind ?? "error"));
      continue;
    }
    const tokens = Number(reply.tokens ?? 0);
    if (tokens > metrics.maxTokens) metrics.maxTokens = tokens;
    metrics.tokensByTurn.push(tokens);
    const state = String(reply.budget?.fold ?? "unknown");
    metrics.foldStates[state] = (metrics.foldStates[state] ?? 0) + 1;
    const note = reply.budget?.note;
    if (typeof note === "string" && note.length > 0) {
      const key = `${state}: ${note.slice(0, 90)}`;
      metrics.notes[key] = (metrics.notes[key] ?? 0) + 1;
    }
    const dispatch = String(reply.budget?.dispatch ?? "safe");
    if (dispatch === "unsafe" || String(reply.budget?.request_safety ?? "safe") === "unsafe") {
      metrics.unsafe += 1;
    }
    if (dispatch === "soft") metrics.worstDispatch = "soft";
    else if (dispatch === "unsafe") metrics.worstDispatch = "unsafe";

    if (reply.structural) {
      const kind = String(reply.structural.kind ?? "");
      const moves = Number(reply.structural.moves ?? 1);
      if (kind === "omit") metrics.omitted += moves;
      if (kind === "decompose") metrics.splits += moves;
    }

    const fold = reply.fold;
    if (fold && typeof fold === "object") {
      metrics.proposals += 1;
      if (fold.parent === true) metrics.rollupProposals += 1;
      if (metrics.firstFoldTurn === 0) metrics.firstFoldTurn = metrics.turns;
      metrics.lastFoldTurn = metrics.turns;
      if (metrics.foldTurns.length < 60) metrics.foldTurns.push(metrics.turns);
      const sent = await call({
        op: "commit",
        session,
        summary: placeholder(Number(fold.bound ?? 0), Number(fold.replaces ?? 0)),
        fold: String(fold.id),
      });
      metrics.commits += 1;
      metrics.sumReplaced += Number(fold.replaces ?? 0);
      metrics.sumSummaryTokens += Math.ceil(placeholder(Number(fold.bound ?? 0), Number(fold.replaces ?? 0)).length / 4);
      if (sent.op === "ok") metrics.accepted += 1;
      else {
        metrics.refused += 1;
        const kind = String(sent.kind ?? "error");
        if (metrics.errors.length < 12) metrics.errors.push(kind);
        if (kind === "no_fold" || kind === "stale_fold") break;
      }
    }
  }
} finally {
  try {
    writer.end();
  } catch {
    // the daemon may already have closed its input
  }
  const code = await Promise.race([child.exited, Bun.sleep(10_000).then(() => -1)]);
  const stderrText = stderrChunks.join("");
  const stderrLines = stderrText.split("\n").filter((line_) => line_.trim().length > 0);
  const report = {
    ...metrics,
    requests,
    exit: code,
    elapsedMs: Math.round(performance.now() - wallStart),
    p50Ms: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    stderrLines: stderrLines.length,
    stderrFirst: (stderrLines[0] ?? "").slice(0, 200),
    traceHash,
    settingsHash,
    stateDir,
  };
  console.log(JSON.stringify(report, null, 2));
}
