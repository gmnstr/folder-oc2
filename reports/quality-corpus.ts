#!/usr/bin/env bun
// WP15a — offline quality-evaluation corpus tooling (ACP-OC2 production readiness, §4.2).
//
// Enumerates candidate sessions from the live OpenCode database and reports per-session
// metrics; optionally exports the selected sessions as ordered row dumps for offline replay.
//
// The database is opened READ-ONLY and never written. Only aggregates, session ids and
// hashes are printed: transcript text is never printed. Exported files do contain the full
// recorded transcript, so treat the output directory as sensitive.
//
// Usage:
//   bun reports/quality-corpus.ts                       # TSV table on stdout
//   bun reports/quality-corpus.ts --json                # JSON array on stdout
//   bun reports/quality-corpus.ts --db <path>
//   bun reports/quality-corpus.ts --export <ids-file> <out-dir>
//
// The `--export` row shape is the shape `reports/2026-11-10-settings-pilot.ts` consumed:
// `{ seq, id, type, raw }`, where `raw` is the OC2 message object (its own `id`, its `type`
// and the stored `data` fields) and `renderedChars(raw)` therefore sees `raw.type`.

import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DEFAULT_DB = "/var/opencode-db/opencode.db";
const ROW_CHARS_LIMIT = 40_000;

/** Characters the daemon counts for one row. Copied verbatim from
 *  `reports/2026-11-10-settings-pilot.ts` so the corpus matches what the daemon measured. */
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

type Metrics = {
  session: string;
  parent: string;
  has_children: boolean;
  providers: string;
  rows: number;
  user_rows: number;
  assistant_rows: number;
  tool_parts: number;
  total_chars: number;
  max_row_chars: number;
  rows_over_40k: number;
  duration_ms: number;
};

type Args =
  | { mode: "help" }
  | { mode: "table"; db: string; json: boolean }
  | { mode: "export"; db: string; idsFile: string; outDir: string };

function usage(): string {
  return [
    "usage:",
    "  bun reports/quality-corpus.ts [--db <path>] [--json]",
    "  bun reports/quality-corpus.ts [--db <path>] --export <ids-file> <out-dir>",
    "",
    "  --db <path>      database file (default " + DEFAULT_DB + "); opened readonly",
    "  --json           print the table as JSON instead of TSV",
    "  --export         write <session>.jsonl + manifest.json under <out-dir>",
    "",
    "No provider calls, no network, no writes to the database. Transcript text is never printed.",
  ].join("\n");
}

function parseArgs(argv: string[]): Args {
  let db = DEFAULT_DB;
  let json = false;
  let exportIds: string | null = null;
  let exportOut: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") return { mode: "help" };
    if (arg === "--json") json = true;
    else if (arg === "--db") {
      const value = argv[++i];
      if (!value) throw new Error("--db needs a path");
      db = value;
    } else if (arg === "--export") {
      exportIds = argv[++i] ?? null;
      exportOut = argv[++i] ?? null;
      if (!exportIds || !exportOut) throw new Error("--export needs <ids-file> <out-dir>");
    } else throw new Error("unexpected argument: " + arg);
  }
  if (exportIds && exportOut) return { mode: "export", db, idsFile: exportIds, outDir: exportOut };
  return { mode: "table", db, json };
}

function openReadonly(path: string): Database {
  // `create: false` matters: with `readonly: true` alone Bun still creates a missing file.
  return new Database(path, { readonly: true, create: false });
}

function providerKey(model: any): string {
  const provider = String(model?.providerID ?? "");
  const id = String(model?.id ?? "");
  if (!provider || !id) return "";
  return provider + "/" + id;
}

function sessionMeta(db: Database): Map<string, { parent: string; durationMs: number; model: string }> {
  const meta = new Map<string, { parent: string; durationMs: number; model: string }>();
  const rows = db
    .query<{ id: string; parent_id: string | null; time_created: number | null; time_updated: number | null; model: string | null }, []>(
      `SELECT id, parent_id, time_created, time_updated, model FROM session_v2`,
    )
    .all();
  for (const row of rows) {
    const created = Number(row.time_created ?? 0);
    const updated = Number(row.time_updated ?? 0);
    meta.set(row.id, {
      parent: String(row.parent_id ?? ""),
      durationMs: created && updated && updated > created ? updated - created : 0,
      model: String(row.model ?? ""),
    });
  }
  return meta;
}

function childrenOf(db: Database): Set<string> {
  const rows = db.query<{ parent_id: string }, []>(`SELECT DISTINCT parent_id FROM session_v2 WHERE parent_id IS NOT NULL`).all();
  return new Set(rows.map((row) => row.parent_id));
}

/** One streaming pass over `session_message`; memory stays bounded by the session count. */
function collect(db: Database): Metrics[] {
  const meta = sessionMeta(db);
  const parents = childrenOf(db);

  type Acc = {
    rows: number;
    user: number;
    assistant: number;
    tools: number;
    chars: number;
    max: number;
    over: number;
    first: number;
    last: number;
    providers: Set<string>;
    missingProviders: number;
  };
  const acc = new Map<string, Acc>();

  const statement = db.query<{ session_id: string; type: string; data: string; time_created: number | null }, []>(
    `SELECT session_id, type, data, time_created FROM session_message`,
  );
  for (const row of statement.iterate() as Iterable<{ session_id: string; type: string; data: string; time_created: number | null }>) {
    let parsed: any;
    try {
      parsed = JSON.parse(row.data);
    } catch {
      throw new Error("unparseable row data in session " + row.session_id + " (type " + row.type + ")");
    }
    const raw = { id: parsed?.id, type: row.type, ...parsed };
    const chars = renderedChars(raw);
    const at = Number(row.time_created ?? 0);

    let entry = acc.get(row.session_id);
    if (!entry) {
      entry = {
        rows: 0,
        user: 0,
        assistant: 0,
        tools: 0,
        chars: 0,
        max: 0,
        over: 0,
        first: at,
        last: at,
        providers: new Set<string>(),
        missingProviders: 0,
      };
      acc.set(row.session_id, entry);
    }

    entry.rows += 1;
    entry.chars += chars;
    if (chars > entry.max) entry.max = chars;
    if (chars > ROW_CHARS_LIMIT) entry.over += 1;
    if (at && (!entry.first || at < entry.first)) entry.first = at;
    if (at && at > entry.last) entry.last = at;

    if (row.type === "user") entry.user += 1;
    if (row.type === "assistant") {
      entry.assistant += 1;
      const key = providerKey(parsed?.model);
      if (key) entry.providers.add(key);
      else entry.missingProviders += 1;
      if (Array.isArray(parsed?.content)) {
        for (const part of parsed.content) if (part?.type === "tool") entry.tools += 1;
      }
    }
  }

  const out: Metrics[] = [];
  for (const [session, entry] of acc) {
    const info = meta.get(session);
    let providers = [...entry.providers].sort().join(",");
    if (!providers && info?.model) {
      // No assistant row carried identity: fall back to the session's recorded model.
      try {
        const key = providerKey(JSON.parse(info.model));
        if (key) providers = key;
      } catch {
        // A malformed session model is not worth failing the whole table over.
      }
    }
    const spanMs = entry.first && entry.last && entry.last > entry.first ? entry.last - entry.first : 0;
    out.push({
      session,
      parent: info?.parent ?? "",
      has_children: parents.has(session),
      providers,
      rows: entry.rows,
      user_rows: entry.user,
      assistant_rows: entry.assistant,
      tool_parts: entry.tools,
      total_chars: entry.chars,
      max_row_chars: entry.max,
      rows_over_40k: entry.over,
      duration_ms: info?.durationMs ? info.durationMs : spanMs,
    });
  }
  out.sort((a, b) => (a.session < b.session ? -1 : a.session > b.session ? 1 : 0));
  return out;
}

const COLUMNS: ReadonlyArray<keyof Metrics> = [
  "session",
  "parent",
  "has_children",
  "providers",
  "rows",
  "user_rows",
  "assistant_rows",
  "tool_parts",
  "total_chars",
  "max_row_chars",
  "rows_over_40k",
  "duration_ms",
];

function cell(value: unknown): string {
  if (typeof value === "boolean") return value ? "1" : "0";
  return String(value);
}

function printTable(metrics: Metrics[], json: boolean): void {
  if (json) {
    process.stdout.write(JSON.stringify(metrics, null, 2) + "\n");
    return;
  }
  const lines = [COLUMNS.join("\t")];
  for (const row of metrics) lines.push(COLUMNS.map((column) => cell(row[column])).join("\t"));
  process.stdout.write(lines.join("\n") + "\n");
}

function summarise(metrics: Metrics[], elapsedMs: number): void {
  const providers = new Set<string>();
  for (const row of metrics) for (const key of row.providers.split(",")) if (key) providers.add(key);
  const overSessions = metrics.filter((row) => row.rows_over_40k > 0).length;
  const withChildren = metrics.filter((row) => row.has_children).length;
  const rows = metrics.reduce((sum, row) => sum + row.rows, 0);
  const rowsOver = metrics.reduce((sum, row) => sum + row.rows_over_40k, 0);
  const chars = metrics.reduce((sum, row) => sum + row.total_chars, 0);
  process.stderr.write(
    [
      "sessions=" + metrics.length,
      "rows=" + rows,
      "providers=" + providers.size,
      "sessions_with_rows_over_40k=" + overSessions,
      "rows_over_40k=" + rowsOver,
      "sessions_with_children=" + withChildren,
      "total_rendered_chars=" + chars,
      "elapsed_ms=" + Math.round(elapsedMs),
    ].join(" ") + "\n",
  );
  process.stderr.write("providers_represented\t" + [...providers].sort().join(",") + "\n");
}

function readIds(path: string): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const id = line.trim();
    if (!id || id.startsWith("#")) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function exportSessions(db: Database, idsFile: string, outDir: string): void {
  const ids = readIds(idsFile);
  if (ids.length === 0) throw new Error("no session ids in " + idsFile);

  const placeholders = ids.map(() => "?").join(",");
  const known = new Set(
    db
      .query<{ session_id: string }, string[]>(`SELECT DISTINCT session_id FROM session_message WHERE session_id IN (${placeholders})`)
      .all(...ids)
      .map((row) => row.session_id),
  );
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new Error("unknown session id(s): " + unknown.join(","));

  mkdirSync(outDir, { recursive: true });

  const metricById = new Map(collect(db).map((row) => [row.session, row]));

  const rowsOf = db.query<{ id: string; type: string; seq: number; data: string }, [string]>(
    `SELECT id, type, seq, data FROM session_message WHERE session_id = ? ORDER BY seq`,
  );

  const entries: Array<Record<string, unknown>> = [];
  let totalRows = 0;
  for (const session of ids) {
    const lines: string[] = [];
    let chars = 0;
    for (const row of rowsOf.iterate(session) as Iterable<{ id: string; type: string; seq: number; data: string }>) {
      let parsed: any;
      try {
        parsed = JSON.parse(row.data);
      } catch {
        throw new Error("unparseable row data in session " + session + " (seq " + row.seq + ")");
      }
      const raw = { id: row.id, type: row.type, ...parsed };
      chars += renderedChars(raw);
      lines.push(JSON.stringify({ seq: row.seq, id: row.id, type: row.type, raw }));
    }
    const bytes = lines.length > 0 ? lines.join("\n") + "\n" : "";
    const file = session + ".jsonl";
    writeFileSync(join(outDir, file), bytes);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    totalRows += lines.length;
    const metrics = metricById.get(session)!;
    entries.push({
      session,
      file,
      sha256,
      rows: lines.length,
      chars,
      metrics: {
        parent: metrics.parent,
        has_children: metrics.has_children,
        providers: metrics.providers,
        rows: metrics.rows,
        user_rows: metrics.user_rows,
        assistant_rows: metrics.assistant_rows,
        tool_parts: metrics.tool_parts,
        total_chars: metrics.total_chars,
        max_row_chars: metrics.max_row_chars,
        rows_over_40k: metrics.rows_over_40k,
        duration_ms: metrics.duration_ms,
      },
    });
    process.stdout.write(session + "\t" + lines.length + "\t" + chars + "\t" + sha256 + "\n");
  }

  const manifest = {
    schema: "acp-oc2-quality-corpus/v1",
    db: db.filename,
    table: "session_message",
    row_shape: "{ seq, id, type, raw }",
    renderer: "reports/2026-11-10-settings-pilot.ts renderedChars",
    sessions: entries,
    totals: { sessions: entries.length, rows: totalRows },
  };
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  process.stdout.write("manifest\t" + join(outDir, "manifest.json") + "\n");
}

function main(argv: string[]): number {
  const args = parseArgs(argv);
  if (args.mode === "help") {
    process.stdout.write(usage() + "\n");
    return 0;
  }

  const db = openReadonly(args.db);
  try {
    if (args.mode === "table") {
      const started = performance.now();
      const metrics = collect(db);
      printTable(metrics, args.json);
      summarise(metrics, performance.now() - started);
      return 0;
    }
    exportSessions(db, args.idsFile, args.outDir);
    return 0;
  } finally {
    db.close();
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write("quality-corpus: " + (error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
}
