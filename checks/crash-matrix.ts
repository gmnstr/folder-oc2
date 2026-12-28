#!/usr/bin/env bun
/**
 * Crash matrix over the v2 protocol (WP13c).
 *
 * Every scenario drives the real daemon (`project/target/debug/folder-oc2d`) over
 * stdio in its own fresh state directory, interrupts it at a chosen durable
 * write, restarts it, and asserts on the state that survives — never on the
 * prose of a reply. Scenario C5 is the byte-equality of `expand(depth:"full")`
 * against the rows that were folded; when the daemon answers `unknown_verb` the
 * scenario prints PEND with that refusal as its reason instead of passing.
 *
 * Before any scenario runs the check binds the report to bytes: it prints the
 * binary's sha256 and mtime, and refuses to run against a binary older than the
 * newest file under `project/src` (a stale stage that cargo did not rebuild can
 * fake either a red or a green).
 *
 * Every assertion family carries a negative control, run out of tree against a
 * patched copy (see the WP13c report): the control must make this check red.
 *
 * Rules the file keeps:
 *  - no scenario inherits another's timeout, and every spawned daemon is
 *    reaped in a `finally` (STATUS.md R7);
 *  - a scenario that cannot be made deterministic prints a named SKIP with the
 *    reason and never relaxes an assertion;
 *  - the journal is walked as binary frames (`store/frame.rs`), not as text.
 *
 * Usage: bun checks/crash-matrix.ts            # every scenario
 *        CM_ONLY=C1,C3 bun checks/crash-matrix.ts
 *        CM_TRACE=1 ...                        # dump every reply
 */

import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { daemonArgv } from "./daemon-args.ts"

const ROOT = resolve(import.meta.dir, "..");
const BIN = process.env.CM_BIN ?? `${ROOT}/project/target/debug/folder-oc2d`;
const FIXTURES = join(import.meta.dir, "fixtures/oc2-v2/rows.json");
const TRACE = process.env.CM_TRACE === "1";
const ONLY = new Set(
  (process.env.CM_ONLY ?? "")
    .split(",")
    .map((part) => part.trim().toUpperCase())
    .filter((part) => part.length > 0),
);
const SCENARIO_BOUND_MS = 45_000;
const CALL_BOUND_MS = 15_000;

const PREAMBLE_MAGIC = Buffer.from("ACPTXNLG", "latin1");
const FRAME_MAGIC = Buffer.from("ACPF", "latin1");
const PREAMBLE_LEN = 36;
const FRAME_HEADER_LEN = 16;
const KIND_COMMIT = 2;

let failures = 0;
let skips = 0;

function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
  if (!ok) failures += 1;
}

function skip(name: string, reason: string): void {
  console.log(`SKIP ${name} (${reason})`);
  skips += 1;
}

function note(line: string): void {
  console.log(`     ${line}`);
}

// ---------------------------------------------------------------------------
// fixture rows

type Row = { id: string; type?: string; raw: Record<string, unknown>; render?: string };

const corpus = JSON.parse(readFileSync(FIXTURES, "utf8")) as {
  fixtures: Array<{
    name: string;
    rows: Array<{ id: string; type?: string; raw: Record<string, unknown>; expect?: { render?: string } }>;
  }>;
};
const byName = new Map(corpus.fixtures.map((fixture) => [fixture.name, fixture]));

/** Take a fixture's rows, renumbered so every scenario has its own id space. */
function take(name: string, seq: { n: number }): Row[] {
  const fixture = byName.get(name);
  if (!fixture) throw new Error(`fixture "${name}" is missing from ${FIXTURES}`);
  return fixture.rows.map((row) => {
    seq.n += 1;
    const taken: Row = { id: `cm_${String(seq.n).padStart(4, "0")}`, type: row.type, raw: structuredClone(row.raw) };
    if (row.expect?.render !== undefined) taken.render = row.expect.render;
    return taken;
  });
}

/**
 * A conversation in the shape a real turn leaves behind: user turns, assistant
 * text, completed and streaming tool parts, a large tool output and an
 * attachment. The oversized row is `tool-output-200k`; the tool group is the
 * `tool-completed` call/result pair.
 */
function conversation(names: string[]): Row[] {
  const seq = { n: 0 };
  return names.flatMap((name) => take(name, seq));
}

const BASE_SHAPE = [
  "user-plain",
  "assistant-text-and-reasoning",
  "tool-completed",
  "user-attachments",
  "tool-error",
  "user-media",
  "tool-provider-executed",
  "user-plain",
  "assistant-text-and-reasoning",
  "tool-completed",
  "user-media",
  "tool-running",
  "tool-completed",
  "tool-streaming",
  "user-plain",
  "assistant-text-and-reasoning",
  "tool-completed",
  "user-media",
];

/** The same shape with the 200 kB tool output, so the journal crosses COMPACT_FLOOR (256 KiB). */
const BIG_SHAPE = [...BASE_SHAPE.slice(0, 8), "tool-output-200k", ...BASE_SHAPE.slice(8)];

// ---------------------------------------------------------------------------
// the daemon

type Reply = Record<string, unknown> & { ok?: boolean; error?: { code?: string; detail?: string } };

/** Every daemon this run has spawned, so a failed scenario can print what it said. */
const spawned: Daemon[] = [];

class Daemon {
  readonly dir: string;
  readonly session: string;
  readonly proc: Bun.Subprocess<"pipe", "pipe", "pipe">;
  readonly stderrLines: string[] = [];
  private pending: Array<{ resolve: (value: Reply) => void; reject: (error: Error) => void; timer: Timer }> = [];
  private buffer = "";
  private closed = false;

  private constructor(dir: string, session: string, proc: Bun.Subprocess<"pipe", "pipe", "pipe">) {
    this.dir = dir;
    this.session = session;
    this.proc = proc;
    void this.pump();
    void this.pumpStderr();
  }

  static start(dir: string, session: string, extraEnv: Record<string, string> = {}): Daemon {
    mkdirSync(dir, { recursive: true });
    const proc = Bun.spawn(daemonArgv(dir), {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, ...extraEnv },
    }) as Bun.Subprocess<"pipe", "pipe", "pipe">;
    const daemon = new Daemon(dir, session, proc);
    spawned.push(daemon);
    return daemon;
  }
  private async pump(): Promise<void> {
    const reader = (this.proc.stdout as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      this.buffer += decoder.decode(value, { stream: true });
      let index = this.buffer.indexOf("\n");
      while (index >= 0) {
        const line = this.buffer.slice(0, index).trim();
        this.buffer = this.buffer.slice(index + 1);
        if (line.length > 0) this.deliver(line);
        index = this.buffer.indexOf("\n");
      }
    }
    this.closeAll(new Error("the daemon closed its stdout"));
  }

  private async pumpStderr(): Promise<void> {
    const reader = (this.proc.stderr as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        this.stderrLines.push(line);
        index = buffer.indexOf("\n");
      }
    }
    if (buffer.trim().length > 0) this.stderrLines.push(buffer);
  }

  private deliver(line: string): void {
    let parsed: Reply;
    try {
      parsed = JSON.parse(line) as Reply;
    } catch {
      this.stderrLines.push(`unparsed stdout: ${line}`);
      return;
    }
    if (TRACE) console.log(`     <- ${line.length > 400 ? `${line.slice(0, 400)}…` : line}`);
    const waiter = this.pending.shift();
    if (!waiter) return;
    clearTimeout(waiter.timer);
    waiter.resolve(parsed);
  }

  private closeAll(error: Error): void {
    this.closed = true;
    for (const waiter of this.pending.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  /** Send one request and wait for its reply, bounded. */
  async call(request: Record<string, unknown>, boundMs = CALL_BOUND_MS): Promise<Reply> {
    if (this.closed) throw new Error("the daemon is not running");
    const line = `${JSON.stringify({ version: 2, session: this.session, ...request })}\n`;
    const reply = new Promise<Reply>((resolveReply, rejectReply) => {
      const timer = setTimeout(() => {
        this.pending = this.pending.filter((entry) => entry.timer !== timer);
        rejectReply(new Error(`no reply to ${String(request.verb ?? request.op)} within ${boundMs} ms`));
      }, boundMs);
      this.pending.push({ resolve: resolveReply, reject: rejectReply, timer });
    });
    this.proc.stdin.write(line);
    await this.proc.stdin.flush();
    return reply;
  }

  /** SIGKILL — the crash the matrix is about. Resolves once the child is gone. */
  async crash(): Promise<void> {
    try {
      this.proc.kill("SIGKILL");
    } catch {
      /* already gone */
    }
    await this.proc.exited;
    this.closeAll(new Error("killed"));
  }

  /** Leave without a signal the store can hear differently: still SIGKILL. */
  async stop(): Promise<void> {
    await this.crash();
  }

  alive(): boolean {
    return this.proc.exitCode === null && !this.closed;
  }
}

// ---------------------------------------------------------------------------
// journal as binary frames

type Walk = { frames: Array<{ kind: number; at: number; body: number }>; end: number; fileLen: number; clean: boolean; reason: string };

function journalPath(dir: string, session: string): string {
  return join(dir, `${session}.journal`);
}

function walkJournal(path: string): Walk {
  const buf = readFileSync(path);
  const frames: Array<{ kind: number; at: number; body: number }> = [];
  if (buf.length < PREAMBLE_LEN) {
    return { frames, end: 0, fileLen: buf.length, clean: false, reason: `file is ${buf.length} bytes, shorter than the ${PREAMBLE_LEN}-byte preamble` };
  }
  if (!buf.subarray(0, 8).equals(PREAMBLE_MAGIC)) {
    return { frames, end: 0, fileLen: buf.length, clean: false, reason: "preamble magic is not ACPTXNLG" };
  }
  let at = PREAMBLE_LEN;
  while (at + FRAME_HEADER_LEN <= buf.length) {
    if (!buf.subarray(at, at + 4).equals(FRAME_MAGIC)) break;
    const body = buf.readUInt32LE(at + 4);
    const kind = buf[at + 8];
    if (at + FRAME_HEADER_LEN + body > buf.length) break;
    frames.push({ kind, at, body });
    at += FRAME_HEADER_LEN + body;
  }
  return {
    frames,
    end: at,
    fileLen: buf.length,
    clean: at === buf.length,
    reason: at === buf.length ? "" : `${buf.length - at} uninterpreted bytes from offset ${at}`,
  };
}

function commitRecords(walk: Walk): number {
  return walk.frames.filter((frame) => frame.kind === KIND_COMMIT).length;
}

/** A torn commit frame: magic, body length 8, kind 2, then only four body bytes. */
function tornCommitFrame(): Buffer {
  const buf = Buffer.alloc(FRAME_HEADER_LEN + 4);
  FRAME_MAGIC.copy(buf, 0);
  buf.writeUInt32LE(8, 4);
  buf[8] = KIND_COMMIT;
  buf.writeUInt32LE(0xdeadbeef, 12);
  buf.writeUInt32LE(0x01020304, 16);
  return buf;
}

// ---------------------------------------------------------------------------
// driving a fold

/**
 * The wire's `sources` is the covered set: the ordered ids of every row the
 * proposal stands in for. `span` is a descriptor — `[sources[0], sources.at(-1)]`
 * — never the covered set, so nothing here may count `span`.
 */
function coveredSources(fold: Record<string, unknown>): string[] {
  return Array.isArray(fold.sources) ? (fold.sources as unknown[]).map(String) : [];
}

/** `span` must bound `sources` exactly: two ids equal to its ends, one id for a leaf. */
function descriptorHolds(fold: Record<string, unknown>, sources: string[]): boolean {
  const span = Array.isArray(fold.span) ? (fold.span as unknown[]).map(String) : [];
  if (sources.length === 0) return span.length === 0;
  if (sources.length === 1) return (span.length === 1 || span.length === 2) && span[0] === sources[0] && span[span.length - 1] === sources[0];
  return span.length === 2 && span[0] === sources[0] && span[1] === sources[sources.length - 1];
}

function summaryFor(fold: Record<string, unknown>): string {
  const sources = coveredSources(fold);
  return `crash matrix fold: ${sources.length} rows (${sources.join(" ")}) collapsed.`;
}

async function syncFor(daemon: Daemon, rows: Row[], targetTokens: number, extra: Record<string, unknown> = {}): Promise<Reply> {
  return daemon.call({ verb: "sync", target_tokens: targetTokens, rows, ...extra });
}

/** Ask for a fold and require the daemon to propose one. */
async function propose(daemon: Daemon, rows: Row[], targetTokens: number): Promise<Record<string, unknown> | null> {
  const reply = await syncFor(daemon, rows, targetTokens);
  if (reply.ok === false) {
    check(`${daemon.session} sync succeeded`, false, `${reply.error?.code}: ${reply.error?.detail}`);
    return null;
  }
  const fold = reply.fold as Record<string, unknown> | null | undefined;
  if (TRACE && fold) {
    const shown: Record<string, unknown> = { ...fold };
    if (typeof shown.prompt === "string") shown.prompt = `${(shown.prompt as string).slice(0, 120)}…(${String((shown.prompt as string).length)} chars)`;
    console.log(`     <- fold ${JSON.stringify(shown)}`);
    const other = { ...reply, fold: "<shown>", budget: "<budget>", projection: `<${Array.isArray(reply.projection) ? reply.projection.length : 0} entries>` };
    console.log(`     <- sync ${JSON.stringify(other)}`);
  }
  if (!fold) {
    check(`${daemon.session} sync proposes a fold`, false, `tokens=${String(reply.tokens)} target=${String(reply.target_tokens)} state=${String(reply.state)}`);
    return null;
  }
  return fold;
}

async function commit(daemon: Daemon, token: string, summary: string): Promise<Reply> {
  return daemon.call({ verb: "commit", fold: token, summary });
}

function projectionIds(reply: Reply): { rendered: Set<string>; covered: Set<string>; summaries: Array<{ block: unknown; at: unknown; covers: string[] }> } {
  const rendered = new Set<string>();
  const covered = new Set<string>();
  const summaries: Array<{ block: unknown; at: unknown; covers: string[] }> = [];
  const projection = Array.isArray(reply.projection) ? (reply.projection as Array<Record<string, unknown>>) : [];
  for (const entry of projection) {
    if (entry.kind === "message") rendered.add(String(entry.id));
    if (entry.kind === "summary") {
      const covers = Array.isArray(entry.covers) ? (entry.covers as unknown[]).map(String) : [];
      for (const id of covers) covered.add(id);
      summaries.push({ block: entry.block, at: entry.at, covers });
    }
  }
  return { rendered, covered, summaries };
}

/** C6: every input row is either rendered verbatim or named by a block. */
function assertAccounting(label: string, reply: Reply, rows: Row[]): { recovered: number; total: number } {
  const { rendered, covered } = projectionIds(reply);
  const input = new Set(rows.map((row) => row.id));
  const known = new Set([...rendered, ...covered]);
  const missing = [...input].filter((id) => !known.has(id));
  const extra = [...known].filter((id) => !input.has(id));
  const recovered = [...input].filter((id) => known.has(id)).length;
  check(
    `${label} C6 every input row is accounted for (${recovered}/${input.size})`,
    missing.length === 0 && extra.length === 0,
    missing.length || extra.length ? `missing=[${missing.slice(0, 6).join(",")}] extra=[${extra.slice(0, 6).join(",")}]` : "",
  );
  return { recovered, total: input.size };
}

// ---------------------------------------------------------------------------
// scenario harness

const live = new Set<Daemon>();

function reaper(): void {
  for (const daemon of [...live]) {
    try {
      daemon.proc.kill("SIGKILL");
    } catch {
      /* gone */
    }
  }
  live.clear();
}

async function scenario(id: string, fn: () => Promise<void>): Promise<void> {
  if (ONLY.size > 0 && !ONLY.has(id)) return;
  const started = Date.now();
  console.log(`\n# ${id}`);
  let timer: Timer | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`bounded wait of ${SCENARIO_BOUND_MS} ms expired`)),
          SCENARIO_BOUND_MS,
        );
      }),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const name = message.startsWith("bounded wait of") ? "bounded wait" : "the scenario threw";
    check(`${id} ${name}`, false, `${message} after ${Date.now() - started} ms`);
    for (const daemon of spawned.splice(0)) {
      const lines = daemon.stderrLines.filter((line) => line.trim().length > 0).slice(-4);
      if (lines.length > 0) console.log(`     stderr ${daemon.dir}: ${lines.join(" | ").slice(0, 800)}`);
    }
  } finally {
    if (timer) clearTimeout(timer);
    reaper();
  }
}

function stateDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `acp-crash-${label}-`));
  return dir;
}

function tracked(daemon: Daemon): Daemon {
  live.add(daemon);
  return daemon;
}

function untrack(daemon: Daemon): void {
  live.delete(daemon);
}

// ---------------------------------------------------------------------------
// C1 — a fold proposal survives a crash before its commit

async function C1(): Promise<void> {
  const rows = conversation(BASE_SHAPE);
  const session = "cm-c1";
  const dir = stateDir("c1");
  const journal = journalPath(dir, session);

  const first = tracked(Daemon.start(dir, session));
  const foldA = await propose(first, rows, 900);
  if (!foldA) return;
  const sourcesA = coveredSources(foldA);
  check("C1 a fold is pending before the crash", true, `token=${String(foldA.token).slice(0, 8)} sources=${sourcesA.length}`);
  check(
    "C1 the proposal names the rows it covers",
    sourcesA.length > 0 && new Set(sourcesA).size === sourcesA.length,
    `sources=${sourcesA.length} distinct=${new Set(sourcesA).size}`,
  );
  check("C1 the span descriptor bounds the covered sources", descriptorHolds(foldA, sourcesA), `span=${JSON.stringify(foldA.span)} sources=${sourcesA.length}`);
  await first.crash();
  untrack(first);
  check("C1 the first daemon is dead before the restart", true);

  const second = tracked(Daemon.start(dir, session));
  const foldB = await propose(second, rows, 900);
  if (!foldB) return;
  const sourcesB = coveredSources(foldB);
  // A comparison of two empty lists would pass vacuously: provenance only means
  // something when the proposal actually names the rows it covers.
  const sameSources = sourcesA.length > 0 && JSON.stringify([...sourcesA].sort()) === JSON.stringify([...sourcesB].sort());
  check("C1 the re-proposal covers the same sources", sameSources, sameSources ? `${sourcesB.length} rows` : `before=${JSON.stringify(sourcesA)} after=${JSON.stringify(sourcesB)}`);
  check("C1 the re-proposal keeps the same source order", sourcesA.length > 0 && JSON.stringify(sourcesA) === JSON.stringify(sourcesB), `before=${JSON.stringify(sourcesA)} after=${JSON.stringify(sourcesB)}`);
  check("C1 the re-proposal keeps the same token bound", foldA.bound_tokens === foldB.bound_tokens, `before=${String(foldA.bound_tokens)} after=${String(foldB.bound_tokens)}`);
  check("C1 a new proposal mints a new token", foldA.token !== foldB.token, "the token is per proposal, so identity is provenance");
  check("C1 the re-proposal's span descriptor still bounds its sources", descriptorHolds(foldB, sourcesB), `span=${JSON.stringify(foldB.span)} sources=${sourcesB.length}`);

  const summary = summaryFor(foldB);
  // The journal ends its bootstrap on a committed pair, so "exactly one commit
  // record" is a delta against the state before this commit, never an absolute.
  const baselineCommits = commitRecords(walkJournal(journal));
  const applied = await commit(second, String(foldB.token), summary);
  if (TRACE) console.log(`     <- commit ${JSON.stringify({ ...applied, projection: `<${Array.isArray(applied.projection) ? applied.projection.length : 0} entries>`, budget: "<budget>" }).slice(0, 900)}`);
  check("C1 the commit is applied once", applied.ok === true && applied.applied === true, `ok=${String(applied.ok)} applied=${String(applied.applied)}`);
  const projectionAfterCommit = JSON.stringify(applied.projection ?? null);
  const walkAfterCommit = walkJournal(journal);
  check("C1 the journal holds exactly one new commit record", commitRecords(walkAfterCommit) === baselineCommits + 1, `records=${commitRecords(walkAfterCommit)} baseline=${baselineCommits} clean=${walkAfterCommit.clean}`);

  const again = await commit(second, String(foldB.token), summary);
  if (TRACE) console.log(`     <- repeat ${JSON.stringify({ ...again, projection: `<${Array.isArray(again.projection) ? again.projection.length : 0} entries>`, budget: "<budget>" }).slice(0, 900)}`);
  const doubleApplied = again.ok === true && again.applied === true;
  // `applied` must be *stated*, not merely not-true: a reply that omits the field
  // says nothing about whether the fold went in a second time, and an assertion
  // that treats omission as success is the check's defect, not the daemon's. On an
  // accepted reply the daemon always sets the boolean (project/src/main.rs:745 for
  // the repeat path, :766 for a first commit); on a refusal it answers
  // `commit_unresolved` instead, and a refusal carries no `applied` at all.
  const refused = again.ok === false && again.error?.code === "commit_unresolved";
  const stated = again.ok === true ? again.applied === false : refused;
  check("C1 a repeated commit does not apply twice", !doubleApplied && stated, `ok=${String(again.ok)} applied=${JSON.stringify(again.applied)} code=${String(again.error?.code)}`);
  check("C1 the projection is unchanged by the repeated commit", JSON.stringify(again.projection ?? null) === projectionAfterCommit);
  const walkAfterRepeat = walkJournal(journal);
  check("C1 the journal still holds exactly one new commit record", commitRecords(walkAfterRepeat) === baselineCommits + 1, `records=${commitRecords(walkAfterRepeat)}`);

  const settled = await syncFor(second, rows, 900);
  if (settled.ok !== false) assertAccounting("C1", settled, rows);
  await second.stop();
  untrack(second);
}

// ---------------------------------------------------------------------------
// C1b/C2 — the commit is durable and its reply is lost

async function killAfterCommitLands(label: string, deterministic: boolean): Promise<void> {
  const rows = conversation(deterministic ? BASE_SHAPE : BIG_SHAPE);
  const session = `cm-${label.toLowerCase()}`;
  const dir = stateDir(label.toLowerCase());
  const journal = journalPath(dir, session);

  // Measured: `FOLDER_OC2_FAULT=compact` cannot fire at bootstrap. `compact_if_due`
  // is reached only from `advance`, after a commit pair is durable
  // (`project/src/main.rs:4183`, `:4212`), and the hook sits at the end of that
  // function (`:4261`) — so C7 arms it from the first request. `floor` fires in
  // `advance` after the journal pair is durable, so the commit stands and only the
  // reply is spoiled — the applied-but-unacknowledged case this scenario needs.
  const first = tracked(Daemon.start(dir, session, deterministic ? { FOLDER_OC2_FAULT: "floor" } : {}));
  const fold = await propose(first, rows, deterministic ? 900 : 1400);
  if (!fold) return;
  const token = String(fold.token);
  const summary = summaryFor(fold);

  const recordsBefore = commitRecords(walkJournal(journal));
  const sizeBefore = existsSync(journal) ? statSync(journal).size : 0;
  let killLanded = false;
  const pending = commit(first, token, summary);
  const settledCommit = pending.then(
    (reply) => ({ kind: "reply" as const, reply }),
    () => ({ kind: "lost" as const }),
  );
  if (deterministic) {
    const outcome = await Promise.race([
      settledCommit,
      first.proc.exited.then((code) => ({ kind: "exit" as const, code })),
    ]);
    if (outcome.kind === "exit") {
      check(`${label} the fault leaves the commit durable`, false, `the daemon exited ${String(outcome.code)} before answering`);
      await first.stop();
      untrack(first);
      return;
    }
    if (outcome.kind === "lost") {
      // The commit was in flight and no reply arrived, while the daemon is still
      // standing — so this is not the exit case above. Record it as a failure
      // rather than reading a reply that was never delivered.
      check(
        `${label} the commit is durable although the client never learned it`,
        false,
        "the client lost the commit without the daemon exiting",
      );
      await first.stop();
      untrack(first);
      return;
    }
    const reply = outcome.reply;
    const recordsAfter = commitRecords(walkJournal(journal));
    killLanded = reply.ok === false && reply.error?.code === "floor" && recordsAfter === recordsBefore + 1;
    check(
      `${label} the commit is durable although the client never learned it`,
      killLanded,
      `ok=${String(reply.ok)} code=${String(reply.error?.code)} records=${recordsAfter} baseline=${recordsBefore} size ${sizeBefore}->${statSync(journal).size}`,
    );
    await first.stop();
    untrack(first);
  } else {
    // Real kill: watch the journal for the commit record and SIGKILL on sight.
    const deadline = Date.now() + 5_000;
    let observed = false;
    while (Date.now() < deadline) {
      if (existsSync(journal)) {
        const walk = walkJournal(journal);
        if (commitRecords(walk) > recordsBefore) {
          observed = true;
          break;
        }
      }
      await Bun.sleep(1);
    }
    if (!observed) {
      // The reply may already have been read; that is the case the brief allows
      // to skip, and only with a printed reason.
      const settledReply = await Promise.race([pending.then((reply) => reply).catch(() => null), Bun.sleep(0).then(() => null)]);
      skip(`${label} kill lands after the durable write`, "the commit record was never observed in the journal before the retry bound; the reply arrived first");
      await first.stop();
      untrack(first);
      if (settledReply) note(`${label} the first attempt replied ${JSON.stringify({ ok: settledReply.ok, applied: settledReply.applied })}`);
      return;
    }
    await first.crash();
    killLanded = true;
    const walk = walkJournal(journal);
    check(`${label} the journal holds a commit record after the kill`, commitRecords(walk) > recordsBefore, `records=${commitRecords(walk)} baseline=${recordsBefore} clean=${walk.clean}`);
  }
  untrack(first);
  if (!deterministic) check(`${label} the daemon died with the commit durable`, killLanded);

  const second = tracked(Daemon.start(dir, session));
  const reconciled = await syncFor(second, rows, deterministic ? 900 : 1400, { fold_token: token });
  const reconciliation = reconciled.reconciliation as Record<string, unknown> | undefined;
  check(
    `${label} reconciliation reports the fold applied`,
    reconciled.ok !== false && reconciliation !== undefined && reconciliation.applied === true,
    `reply=${JSON.stringify({ ok: reconciled.ok, code: reconciled.error?.code, reconciliation })}`,
  );

  if (reconciliation?.applied !== true) {
    // Evidence for the report: did the proposal record survive the restart, and
    // does it still name the token this sync asked about?
    const remembered = (() => {
      try {
        return JSON.parse(readFileSync(join(dir, `${session}.proposal`), "utf8")) as { token?: string; span?: number[] };
      } catch {
        return null;
      }
    })();
    const appliedRecord = (() => {
      try {
        return readFileSync(join(dir, `${session}.applied`), "utf8").trim();
      } catch {
        return "<absent>";
      }
    })();
    note(
      `${label} the state directory now records proposal token=${String(remembered?.token)}` +
        ` span=${Array.isArray(remembered?.span) ? remembered.span.length : "none"} (asked ${token}); .applied=${appliedRecord}`,
    );
  }

  const { covered, summaries } = projectionIds(reconciled);
  const sources = coveredSources(fold);
  const covers = sources.length > 0 && sources.every((id) => covered.has(id));
  check(
    `${label} the committed block covers the folded rows`,
    summaries.length >= 1 && covers,
    `summaries=${summaries.length} sources=${sources.length} span=${JSON.stringify(fold.span)} descriptor=${descriptorHolds(fold, sources)}`,
  );
  check(`${label} the span descriptor bounds the covered sources`, descriptorHolds(fold, sources), `span=${JSON.stringify(fold.span)} sources=${sources.length}`);

  const commitsNow = commitRecords(walkJournal(journal));
  const repeat = await commit(second, token, summary);
  const walkAfterRepeat = walkJournal(journal);
  check(
    `${label} a repeated commit does not apply twice`,
    repeat.applied !== true && commitRecords(walkAfterRepeat) === commitsNow,
    `applied=${String(repeat.applied)} code=${String(repeat.error?.code)} records=${commitRecords(walkAfterRepeat)}`,
  );
  if (repeat.ok !== false) assertAccounting(label, repeat, rows);
  await second.stop();
  untrack(second);
}

async function C1b(): Promise<void> { await killAfterCommitLands("C1b", true); }
async function C2(): Promise<void> { await killAfterCommitLands("C2", false); }

// ---------------------------------------------------------------------------
// C3 — a torn record at the tail is dropped, not interpreted

async function C3(): Promise<void> {
  const rows = conversation(BASE_SHAPE);
  const session = "cm-c3";
  const dir = stateDir("c3");
  const journal = journalPath(dir, session);

  const first = tracked(Daemon.start(dir, session));
  const fold = await propose(first, rows, 900);
  if (!fold) return;
  const applied = await commit(first, String(fold.token), summaryFor(fold));
  check("C3 the first commit is applied", applied.ok === true && applied.applied === true);
  const goodWalk = walkJournal(journal);
  check("C3 the clean journal ends on a frame boundary", goodWalk.clean, goodWalk.reason);
  const goodCommits = commitRecords(goodWalk);
  const goodLength = goodWalk.end;
  const goodProjection = JSON.stringify(applied.projection ?? null);
  await first.stop();
  untrack(first);

  const torn = tornCommitFrame();
  appendFileSync(journal, torn);
  note(`C3 appended ${torn.length} bytes of a truncated commit frame at offset ${goodLength}`);

  const second = tracked(Daemon.start(dir, session));
  const replayed = await syncFor(second, rows, 900);
  check("C3 recovery succeeds over a torn tail", replayed.ok !== false, `code=${String(replayed.error?.code)} detail=${String(replayed.error?.detail)}`);
  const recoveredProjection = JSON.stringify(replayed.projection ?? null);
  check("C3 the previously committed state is intact", replayed.ok !== false && recoveredProjection === goodProjection, "the projection is byte-identical to the one the commit replied");
  const damagedWalk = walkJournal(journal);
  check("C3 the torn bytes are not read as a record", commitRecords(damagedWalk) === goodCommits, `records=${commitRecords(damagedWalk)} expected=${goodCommits}`);

  const dropped = second.stderrLines.filter((line) => /dropping\s+\d+\s+uninterpreted bytes/.test(line) && line.includes(basename(journal)));
  check(
    "C3 the daemon names the dropped bytes on stderr",
    dropped.length === 1,
    dropped.length === 0
      ? `no stderr line matched /dropping \\d+ uninterpreted bytes/ and ${basename(journal)}; stderr=${JSON.stringify(second.stderrLines.slice(0, 3))}`
      : "",
  );

  // The next append is the place the tail is discarded: after it the file must
  // end on a frame boundary again and still hold the earlier commit.
  const secondFold = await propose(second, rows, 140);
  if (secondFold) {
    const secondApplied = await commit(second, String(secondFold.token), summaryFor(secondFold));
    check("C3 a commit after the torn tail is applied", secondApplied.ok === true && secondApplied.applied === true, `code=${String(secondApplied.error?.code)}`);
    const after = walkJournal(journal);
    check("C3 the torn tail is discarded by the next append", after.clean && commitRecords(after) === goodCommits + 1, `${after.reason} records=${commitRecords(after)}`);
  } else {
    skip("C3 the torn tail is discarded by the next append", "the daemon proposed no second fold at a 140-token window, so no append happened");
  }
  assertAccounting("C3", replayed, rows);
  await second.stop();
  untrack(second);
}

// ---------------------------------------------------------------------------
// C4 — an invalidation is durable and nothing is folded from stale sources

async function C4(): Promise<void> {
  const session = "cm-c4";
  const dir = stateDir("c4");
  const rowsA = conversation(BASE_SHAPE);
  // Rewritten history: the first six turns are replaced, the tail is carried.
  const rewritten = conversation(["user-plain", "tool-completed", "user-media", "assistant-text-and-reasoning", "user-attachments", "tool-error"]);
  const seqB = { n: 4000 };
  const rowsB = [...rewritten.map((row) => ({ ...row, id: `cm_${seqB.n++}` })), ...rowsA.slice(12)];

  const first = tracked(Daemon.start(dir, session, { FOLDER_OC2_FAULT: "reproject" }));
  const fold = await propose(first, rowsA, 900);
  if (!fold) return;
  const sources = coveredSources(fold);
  const applied = await commit(first, String(fold.token), summaryFor(fold));
  check("C4 the fold is applied before the rewrite", applied.ok === true && applied.applied === true);
  check("C4 the span descriptor bounds the folded sources", descriptorHolds(fold, sources), `span=${JSON.stringify(fold.span)} sources=${sources.length}`);
  const before = projectionIds(applied);
  check("C4 the block covers the folded rows", sources.every((id) => before.covered.has(id)), `covered=${before.covered.size}`);

  const rewrite = await syncFor(first, rowsB, 900);
  check(
    "C4 the rewrite is refused at the reprojection boundary",
    rewrite.ok === false && rewrite.error?.code === "reproject",
    `ok=${String(rewrite.ok)} code=${String(rewrite.error?.code)}`,
  );
  await first.crash();
  untrack(first);
  check("C4 the daemon is killed with the invalidation durable", true);

  const second = tracked(Daemon.start(dir, session));
  const replayed = await syncFor(second, rowsB, 900);
  check("C4 recovery succeeds after the interrupted rewrite", replayed.ok !== false, `code=${String(replayed.error?.code)} detail=${String(replayed.error?.detail)}`);
  if (replayed.ok === false) {
    await second.stop();
    untrack(second);
    return;
  }
  const after = projectionIds(replayed);
  const bIds = new Set(rowsB.map((row) => row.id));
  const stale = after.summaries.filter((summary) => summary.covers.some((id) => !bIds.has(id)));
  check("C4 no block survives over rows the rewrite removed", stale.length === 0, stale.length ? JSON.stringify(stale[0]) : "");
  const newFold = replayed.fold as Record<string, unknown> | null | undefined;
  if (newFold) {
    const newSources = coveredSources(newFold);
    check(
      "C4 a new proposal covers only the rewritten history",
      newSources.length > 0 && newSources.every((id) => bIds.has(id)) && descriptorHolds(newFold, newSources),
      `sources=${newSources.length} outside=${newSources.filter((id) => !bIds.has(id)).length} span=${JSON.stringify(newFold.span)}`,
    );
  }
  assertAccounting("C4", replayed, rowsB);
  await second.stop();
  untrack(second);
}

// ---------------------------------------------------------------------------
// C5 — expand(full) equals the folded rows byte for byte

/** The longest string anywhere inside a row's raw JSON — the payload a render must not lose. */
function longestString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    let best: string | undefined;
    for (const item of value) {
      const found = longestString(item);
      if (found !== undefined && (best === undefined || found.length > best.length)) best = found;
    }
    return best;
  }
  if (value !== null && typeof value === "object") {
    let best: string | undefined;
    for (const item of Object.values(value as Record<string, unknown>)) {
      const found = longestString(item);
      if (found !== undefined && (best === undefined || found.length > best.length)) best = found;
    }
    return best;
  }
  return undefined;
}

/** The fold prompt carries every covered row rendered whole: `### <id> (<type>)` then the text. */
function promptBlocks(prompt: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of prompt.split("\n### ").slice(1)) {
    const nl = part.indexOf("\n");
    const head = nl === -1 ? part : part.slice(0, nl);
    let text = nl === -1 ? "" : part.slice(nl + 1);
    if (text.endsWith("\n")) text = text.slice(0, -1);
    const match = /^(.*) \(([^)]*)\)$/.exec(head);
    out.set(match ? match[1] : head, text);
  }
  return out;
}

const EXPAND_PAGE_CAP = 32;

/** `expand(depth:"full")` on `blk:<n>`, following `pages` so a paged block is compared whole. */
async function expandAll(
  daemon: Daemon,
  block: unknown,
  maxTokens = 8_000_000,
): Promise<{ items: Array<Record<string, unknown>>; failure?: string }> {
  const items: Array<Record<string, unknown>> = [];
  for (let page = 1; page <= EXPAND_PAGE_CAP; page += 1) {
    const reply = await daemon.call({ verb: "expand", handle: `blk:${String(block)}`, depth: "full", page, max_tokens: maxTokens });
    if (reply.ok === false) {
      return { items, failure: `${String(reply.error?.code)}: ${String(reply.error?.detail)}` };
    }
    const pageItems = Array.isArray(reply.items) ? (reply.items as Array<Record<string, unknown>>) : [];
    items.push(...pageItems);
    const pages = Number(reply.pages ?? 1);
    if (pageItems.length === 0 || page >= pages) {
      if (typeof reply.reason === "string") return { items, failure: `reason: ${reply.reason}` };
      return { items };
    }
  }
  return { items, failure: `expanded more than ${EXPAND_PAGE_CAP} pages` };
}

async function C5(): Promise<void> {
  const rows = conversation([...BASE_SHAPE, "tool-output-50k", "tool-completed"]);
  const session = "cm-c5";
  const dir = stateDir("c5");
  const daemon = tracked(Daemon.start(dir, session));
  const fold = await propose(daemon, rows, 900);
  if (!fold) {
    await daemon.stop();
    untrack(daemon);
    return;
  }
  const sources = coveredSources(fold);
  const applied = await commit(daemon, String(fold.token), summaryFor(fold));
  check("C5 the fold is applied", applied.ok === true && applied.applied === true);
  check("C5 the span descriptor bounds the folded sources", descriptorHolds(fold, sources), `span=${JSON.stringify(fold.span)} sources=${sources.length}`);
  const { summaries } = projectionIds(applied);
  check("C5 the projection renders the block", summaries.length >= 1, `summaries=${summaries.length}`);
  const foldBlock = sources.length > 0 ? summaries.find((summary) => summary.covers.length === sources.length && sources.every((id) => summary.covers.includes(id))) : undefined;
  check("C5 the projection carries the fold the commit applied", foldBlock !== undefined, `blocks=${summaries.map((s) => String(s.block)).join(",")} sources=${sources.length}`);

  const probe = await expandAll(daemon, foldBlock?.block ?? summaries[0]?.block ?? 0);
  if (probe.failure?.startsWith("unknown_verb")) {
    skip(
      "C5 expand(full) is byte-equal to the folded rows",
      `PEND: the daemon advertises no expand verb (reply ok=false code=unknown_verb, ${probe.failure})`,
    );
    note(`C5 ${summaries.reduce((sum, s) => sum + s.covers.length, 0)} folded rows remain unverifiable until the expand verb lands`);
    await daemon.stop();
    untrack(daemon);
    return;
  }

  // Reference texts: the fold prompt (the daemon's own rendering of the covered
  // rows) and, where the frozen corpus declares one, the pre-model oracle.
  const promptRef = typeof fold.prompt === "string" ? promptBlocks(fold.prompt) : new Map<string, string>();
  const byId = new Map(rows.map((row) => [row.id, row]));
  let compared = 0;
  let unverified = 0;
  let mismatched = 0;
  let payloads = 0;
  const payloadMisses: string[] = [];
  const misses: string[] = [];
  let expanded = 0;
  for (const summary of summaries) {
    const whole = summary === foldBlock ? probe : await expandAll(daemon, summary.block);
    const items = whole.items;
    check(
      `C5 block ${String(summary.block)} expands to every row it covers`,
      whole.failure === undefined && items.length === summary.covers.length,
      `items=${items.length} covers=${summary.covers.length}${whole.failure ? ` failure=${whole.failure}` : ""}`,
    );
    for (let index = 0; index < Math.min(items.length, summary.covers.length); index += 1) {
      const item = items[index];
      const id = summary.covers[index];
      const text = typeof item.text === "string" ? item.text : undefined;
      expanded += 1;
      const expected = promptRef.get(id) ?? byId.get(id)?.render;
      if (expected === undefined || text === undefined) {
        // No rendered reference exists for this row (a structural digest over a row
        // the fold prompt does not carry). Comparing its text with the renderer that
        // produced it would be tautological, so assert the losslessness that is
        // checkable instead: the row's longest payload string survives verbatim.
        const payload = longestString(byId.get(id)?.raw);
        if (payload !== undefined && payload.length >= 1000 && text !== undefined) {
          payloads += 1;
          if (!text.includes(payload) && payloadMisses.length < 3) {
            payloadMisses.push(`${id} loses ${payload.length} chars of payload`);
          }
        } else {
          unverified += 1;
        }
        continue;
      }
      compared += 1;
      if (text !== expected) {
        mismatched += 1;
        if (misses.length < 3) {
          misses.push(`${id} expected ${expected.length} chars, got ${text.length} chars`);
        }
      }
    }
  }
  check(
    "C5 expand(full) returns the folded rows byte for byte",
    compared > 0 && mismatched === 0,
    `compared=${compared} expanded=${expanded} mismatched=${mismatched}${misses.length ? ` e.g. ${misses.join("; ")}` : ""}`,
  );
  const declared = rows.filter((row) => row.render !== undefined).length;
  check(
    "C5 the oversized row keeps its payload verbatim",
    payloads > 0 && payloadMisses.length === 0,
    `payloads=${payloads}${payloadMisses.length ? ` ${payloadMisses.join("; ")}` : ""}`,
  );
  check(
    "C5 the comparison covers the oversized row and the tool group",
    compared >= sources.length && sources.length > 0,
    `compared=${compared} folded=${sources.length} payloads=${payloads} unverified=${unverified} rendered=${declared}`,
  );
  await daemon.stop();
  untrack(daemon);
}

// ---------------------------------------------------------------------------
// C7 — the fault fires after a client-commit-driven compaction

const CM_COMPACT_EVERY = 8;
const CM_COMPACT_FLOOR = 256 * 1024;
const CM_COMPACT_BYTES = 2 * 1024 * 1024;

type CompactionDrive = {
  /** Revisions of every commit the daemon answered, in order. */
  answers: number[];
  /** The fold token of the last commit sent, answered or not. */
  token: string | null;
  /** 1-based index of the commit that drove the compaction, or null. */
  trigger: number | null;
  /** Exit code of the process when the fault fired, or null. */
  exitCode: number | null;
  /** True when the process closed the stream without a reply and without an exit. */
  lost: boolean;
  /** The rows the host last sent, so the projection can be judged against them. */
  rows: Row[];
  /** Journal length before each commit (index 0 is the bootstrap). */
  pre: number[];
  /** Journal length after each commit. */
  post: number[];
  /** The compaction the daemon reported, or null. */
  compaction: Record<string, unknown> | null;
  /** The prompt text each fold promised, per row id, across every proposed fold. */
  refs: Map<string, string>;
};

/**
 * Commit until the daemon compacts, growing the history as it goes so every commit
 * has a new tail to fold.
 *
 * The counter opens one short of the cadence on every open
 * (`project/src/main.rs:1951`), so the first commit after a reopen is the one that
 * tries; a journal under COMPACT_FLOOR sends it back to zero and the cadence
 * restarts from there (`project/src/main.rs:4237-4240`). `compact_if_due` is only
 * ever called from `advance`, i.e. after a commit pair is durable
 * (`project/src/main.rs:4183`, `:4212`) — never from the bootstrap path — so
 * `FOLDER_OC2_FAULT=compact` can be armed before the first request.
 */
async function driveToCompaction(
  label: string,
  dir: string,
  session: string,
  all: Row[],
  fault: boolean,
): Promise<CompactionDrive> {
  const journal = journalPath(dir, session);
  const size = (): number => (existsSync(journal) ? statSync(journal).size : 0);
  const daemon = tracked(Daemon.start(dir, session, fault ? { FOLDER_OC2_FAULT: "compact" } : {}));
  const drive: CompactionDrive = {
    answers: [],
    token: null,
    trigger: null,
    exitCode: null,
    lost: false,
    rows: [],
    pre: [],
    post: [],
    compaction: null,
    refs: new Map(),
  };
  // A history that folds has to grow: after a commit the fold covers every row the
  // host sent, so a sync that repeats those rows proposes nothing. Each step adds
  // the next slice of `all`, and the slice starts wide enough that the journal is
  // past COMPACT_FLOOR by the second commit without a single row large enough for
  // `digest_oversized` (`project/src/main.rs:3861`, cap 40 000 chars) to commit on
  // its own — a structural commit is still a commit, and the fault would fire on a
  // sync rather than on the request this scenario is about.
  let prefix = Math.min(45, all.length);
  try {
    for (let step = 1; step <= 40 && drive.trigger === null; step += 1) {
      drive.rows = all.slice(0, prefix);
      const before = size();
      const syncReply = await syncFor(daemon, drive.rows, 900);
      const fold = (syncReply.fold ?? null) as Record<string, unknown> | null;
      if (typeof fold?.prompt === "string") {
        for (const [id, text] of promptBlocks(fold.prompt)) drive.refs.set(id, text);
      }
      if (!fold) {
        if (prefix < all.length) {
          prefix = Math.min(all.length, prefix + 5);
          continue;
        }
        break;
      }
      const token = String(fold.token);
      drive.token = token;
      const pending = commit(daemon, token, summaryFor(fold));
      const settled = pending.then(
        (reply) => ({ kind: "reply" as const, reply }),
        () => ({ kind: "lost" as const }),
      );
      const outcome = await Promise.race([
        settled,
        daemon.proc.exited.then((code) => ({ kind: "exit" as const, code })),
      ]);
      const index = drive.answers.length + 1;
      drive.pre.push(before);
      drive.post.push(size());
      if (outcome.kind === "exit") {
        drive.trigger = index;
        drive.exitCode = outcome.code;
        break;
      }
      if (outcome.kind === "lost") {
        // The exit is what the reply was lost to: stdout closes on process death,
        // so the rejection can win the race before `exited` resolves. Wait for the
        // code (bounded) rather than reporting a lost commit.
        const code = daemon.proc.exitCode ?? (await Promise.race([daemon.proc.exited, Bun.sleep(2_000).then(() => null)]));
        if (code === null) {
          drive.lost = true;
          check(`${label} commit ${index} is answered`, false, "the stream closed without a reply and the process is still running");
          break;
        }
        drive.trigger = index;
        drive.exitCode = code;
        break;
      }
      const reply = outcome.reply;
      const applied = reply.ok === true && reply.applied === true;
      check(
        `${label} commit ${index} is answered and applied`,
        applied,
        `ok=${String(reply.ok)} applied=${String(reply.applied)}${reply.error ? ` error=${String(reply.error.code)}: ${String(reply.error.detail)}` : ""}`,
      );
      if (!applied) break;
      drive.answers.push(Number(reply.commit_rev));

      const status = await daemon.call({ verb: "status" });
      if (status.ok !== true) {
        check(`${label} status after commit ${index} is served`, false, `${String(status.error?.code)}: ${String(status.error?.detail)}`);
        break;
      }
      const compaction = (status.compaction ?? null) as Record<string, unknown> | null;
      if (fault) {
        // Nothing but a commit may reach `compact_if_due`, so a compaction here
        // would mean the counter or the byte trigger ran ahead of the drive.
        check(`${label} commit ${index} is answered before the fault fires`, compaction === null, `status.compaction=${JSON.stringify(compaction)}`);
        if (compaction !== null) break;
      } else if (compaction !== null) {
        drive.trigger = index;
        drive.compaction = compaction;
      }
      if (prefix < all.length) prefix = Math.min(all.length, prefix + 5);
    }
  } finally {
    await daemon.stop();
    untrack(daemon);
  }
  return drive;
}

async function C7(): Promise<void> {
  const session = "cm-c7";
  const dir = stateDir("c7");
  // Every fixture here stays under `SUMMARY_ROW_CHARS` (40 000), so the structural
  // pass in `sync` has nothing to digest and cannot commit ahead of the drive; the
  // history reaches the journal floor by growing in rows, not in one oversized row.
  const all = conversation([
    ...BASE_SHAPE,
    ...BASE_SHAPE,
    ...BASE_SHAPE,
    ...BASE_SHAPE,
    ...BASE_SHAPE,
    ...BASE_SHAPE,
    ...BASE_SHAPE,
  ]);

  // ---- the fault: a commit lands, the compaction it drove dies -----------------
  const faulted = await driveToCompaction("C7", dir, session, all, true);
  note(
    `C7 drive commits=${faulted.answers.length} trigger=${String(faulted.trigger)} exit=${String(faulted.exitCode)} pre=[${faulted.pre.join(",")}] post=[${faulted.post.join(",")}]`,
  );
  check(
    "C7 the fault fires on a commit-driven compaction",
    faulted.trigger !== null && faulted.answers.length >= 1,
    `answered=${faulted.answers.length} trigger=${String(faulted.trigger)} exit=${String(faulted.exitCode)}`,
  );
  check("C7 the faulted process exits with 70", faulted.exitCode === 70, `exit=${String(faulted.exitCode)}`);
  check(
    "C7 the compaction-triggering commit is not answered",
    faulted.trigger !== null && faulted.trigger === faulted.answers.length + 1 && !faulted.answers.includes(faulted.trigger),
    `trigger=${String(faulted.trigger)} answered=${faulted.answers.length}`,
  );
  // The daemon's own rule, replayed from the measured journal sizes
  // (`project/src/main.rs:4179`, `:4230-4232`, `:4237-4240`): the counter starts one
  // short of the cadence because `attach` sets it so on every open (`:1951`), a commit
  // is skipped only while both the counter is short of COMPACT_EVERY and the journal is
  // short of COMPACT_BYTES, and a commit that passes that test while still under
  // COMPACT_FLOOR clears the counter instead of compacting. The compaction must fall
  // exactly where that simulation says, so the scenario cannot pass on a daemon that
  // compacts early or late.
  const expectedTrigger = ((): number | null => {
    let counter = CM_COMPACT_EVERY - 1;
    for (let index = 0; index < faulted.post.length; index += 1) {
      counter += 1;
      // The daemon measures the journal after the commit is appended. For every
      // answered commit that is `post[index]`; for the commit that triggered the
      // compaction the drive measured the file *after* the daemon had rewritten it,
      // so the size the daemon saw is at least the `pre[index]` recorded before the
      // commit, and the two agree on every branch whenever `pre[index]` is already
      // past COMPACT_FLOOR (asserted below).
      const bytes = Math.max(Number(faulted.post[index] ?? 0), Number(faulted.pre[index] ?? 0));
      if (counter < CM_COMPACT_EVERY && bytes < CM_COMPACT_BYTES) continue;
      if (bytes < CM_COMPACT_FLOOR) {
        counter = 0;
        continue;
      }
      return index + 1;
    }
    return null;
  })();
  const beforeTrigger = Number(faulted.pre[(faulted.trigger ?? 1) - 1] ?? 0);
  check(
    "C7 the compaction lands where COMPACT_EVERY and COMPACT_FLOOR put it",
    faulted.trigger !== null && faulted.trigger === expectedTrigger,
    `trigger=${String(faulted.trigger)} expected=${String(expectedTrigger)} post=[${faulted.post.join(",")}]`,
  );
  check(
    "C7 the byte trigger did not drive the compaction",
    beforeTrigger >= CM_COMPACT_FLOOR && beforeTrigger < CM_COMPACT_BYTES,
    `journal=${beforeTrigger} floor=${CM_COMPACT_FLOOR} bytes=${CM_COMPACT_BYTES}`,
  );

  // ---- the store after the crash ----------------------------------------------
  const journal = journalPath(dir, session);
  const answeredRev = faulted.answers[faulted.answers.length - 1];
  const afterCrash = walkJournal(journal);
  const pairs = commitRecords(afterCrash);
  check("C7 the crashed store holds exactly one checkpoint pair", pairs === 1, `commit records=${pairs} bytes=${afterCrash.fileLen} clean=${String(afterCrash.clean)}`);
  // The checkpoint is one state, so it cannot be larger than the bytes that were
  // already on disk before the compaction wrote it (`bytes_before` is reported by
  // the control leg, which runs the same drive without the fault).
  check(
    "C7 the checkpoint fits inside the journal it replaced",
    afterCrash.fileLen > 0 && afterCrash.fileLen < CM_COMPACT_BYTES,
    `checkpoint=${afterCrash.fileLen} bound=${CM_COMPACT_BYTES}`,
  );

  // ---- the restart: no fault, same state directory -----------------------------
  const second = tracked(Daemon.start(dir, session));
  try {
    // A fresh process has no session open yet: `status` is refused with
    // `closed: session is not open` until a request opens the store. The settle sync
    // is that request, so it is both the "the session opens" assertion and the
    // projection the restart owes the host.
    const settled = await syncFor(second, faulted.rows, 900);
    check(
      "C7 the session opens on the crashed store",
      settled.ok === true,
      `${String(settled.error?.code)}: ${String(settled.error?.detail)}`,
    );
    const status = await second.call({ verb: "status" });
    check("C7 the restarted session reports status", status.ok === true, `${String(status.error?.code)}: ${String(status.error?.detail)}`);
    // The fault sits after `advance` (`project/src/main.rs:4261`), i.e. after the
    // commit pair is durable — so the commit the client never saw answered *is*
    // committed state, and the restart owes exactly one revision more than the last
    // reply the client received. A revision below `answeredRev` would be lost work;
    // more than one would be a commit the client never asked for.
    check(
      "C7 the crash loses no answered commit and invents none",
      status.ok === true && Number(status.commit_rev) === answeredRev + 1,
      `answered=${String(answeredRev)} restart=${String(status.commit_rev)} expected=${String(answeredRev + 1)}`,
    );
    const compaction = (status.compaction ?? null) as Record<string, unknown> | null;
    // `compaction` is process-local: it is assigned only inside `compact_if_due`
    // (`project/src/main.rs:4245`/`:4268`) and never restored when a store is
    // opened, so a restarted daemon cannot report it. The checkpoint itself is
    // asserted where it is durable (the single pair above) and where the daemon
    // reports it (the control leg below); this line records what the restart says.
    note(`C7 restarted status.compaction=${JSON.stringify(compaction)}`);

    assertAccounting("C7", settled, faulted.rows);
    const { summaries } = projectionIds(settled);
    const byId = new Map(faulted.rows.map((row) => [row.id, row]));
    let covered = 0;
    let empty = 0;
    let mismatched = 0;
    for (const summary of summaries) {
      const whole = await expandAll(second, summary.block);
      if (whole.failure !== undefined) {
        check(`C7 block ${summary.block} expands after the crash`, false, whole.failure);
        continue;
      }
      check(
        `C7 block ${summary.block} expands to every row it covers`,
        whole.items.length === summary.covers.length,
        `items=${whole.items.length} covers=${summary.covers.length}`,
      );
      for (let index = 0; index < summary.covers.length; index += 1) {
        const id = summary.covers[index];
        const text = typeof whole.items[index]?.text === "string" ? String(whole.items[index].text) : "";
        if (text.length === 0) {
          empty += 1;
          continue;
        }
        const expected = byId.get(id)?.render ?? longestString(byId.get(id)?.raw);
        if (expected !== undefined && text !== expected) mismatched += 1;
        covered += 1;
      }
    }
    check("C7 no summary hides a dropped row", empty === 0 && covered > 0, `covered=${covered} empty=${empty} summaries=${summaries.length}`);
    check("C7 every folded row expands to the bytes the host sent", mismatched === 0 && covered > 0, `compared=${covered} mismatched=${mismatched}`);

    // A reply the host never received must not be indistinguishable from one it did:
    // the fold it names has to be reconcilable, not silently applied a second time.
    if (faulted.token !== null) {
      const replay = await commit(second, faulted.token, "C7 replay of the commit whose reply was lost");
      // The daemon must state the answer, so the field's presence is part of the
      // claim: an accepted reply states `applied:false` with the reconciliation
      // naming the fold that is in the journal (project/src/main.rs:742-757), and a
      // refusal states `commit_unresolved` because the journal cannot say
      // (PROTOCOL-V2.md:67). A reply that omits `applied` while `ok` is true used to
      // satisfy the disjunction below without answering anything.
      const replayStated =
        (replay.ok === true && typeof replay.applied === "boolean" && replay.applied === false) ||
        (replay.ok === false && replay.error?.code === "commit_unresolved");
      check(
        "C7 the unacknowledged commit is not applied twice",
        replayStated && Number(replay.commit_rev ?? answeredRev + 1) <= answeredRev + 1,
        `ok=${String(replay.ok)} applied=${JSON.stringify(replay.applied)} commit_rev=${String(replay.commit_rev)} answered=${String(answeredRev)}${replay.error ? ` error=${String(replay.error.code)}` : ""}`,
      );
      const after = await second.call({ verb: "status" });
      check(
        "C7 the replay leaves the committed revision where the crash left it",
        after.ok === true && Number(after.commit_rev) <= answeredRev + 1,
        `answered=${String(answeredRev)} after=${String(after.commit_rev)}`,
      );
    }
  } finally {
    await second.stop();
    untrack(second);
  }

  // ---- the control: the same drive, the fault removed ---------------------------
  const controlDir = stateDir("c7-control");
  const control = await driveToCompaction("C7 control", controlDir, "cm-c7c", all, false);
  note(
    `C7 control commits=${control.answers.length} trigger=${String(control.trigger)} compaction=${JSON.stringify(control.compaction)}`,
  );
  check(
    "C7 control the compaction happens with the fault removed",
    control.trigger !== null && control.compaction !== null,
    `answered=${control.answers.length} trigger=${String(control.trigger)}`,
  );
  check(
    "C7 control the commit that drove the compaction is answered",
    control.trigger !== null && control.answers.length === control.trigger && !control.lost,
    `answered=${control.answers.length} trigger=${String(control.trigger)}`,
  );
  check(
    "C7 control the checkpoint reports bytes removed",
    control.compaction !== null &&
      Number(control.compaction.bytes_after) < Number(control.compaction.bytes_before) &&
      Number(control.compaction.records_removed) >= 1,
    `compaction=${JSON.stringify(control.compaction)}`,
  );
  // The two legs run the same drive, so the store the crash left behind has to be
  // the same checkpoint the control reports: one state, smaller than the journal it
  // replaced. This is where `bytes_after < bytes_before` is available at all —
  // the faulted daemon died before it could report its own compaction.
  check(
    "C7 the crashed store is the checkpoint the control's compaction writes",
    control.compaction !== null && afterCrash.fileLen <= Number(control.compaction.bytes_before),
    `checkpoint=${afterCrash.fileLen} control_before=${String(control.compaction?.bytes_before)} control_after=${String(control.compaction?.bytes_after)}`,
  );
}

// ---------------------------------------------------------------------------
// main

function fileDigest(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Newest mtime under a directory tree, as `{ path, mtimeMs }`. */
function newestFile(dir: string): { path: string; mtimeMs: number } | null {
  let newest: { path: string; mtimeMs: number } | null = null;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return null;
  }
  for (const name of entries) {
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) {
      const deeper = newestFile(path);
      if (deeper && (newest === null || deeper.mtimeMs > newest.mtimeMs)) newest = deeper;
    } else if (newest === null || info.mtimeMs > newest.mtimeMs) {
      newest = { path, mtimeMs: info.mtimeMs };
    }
  }
  return newest;
}

/**
 * A stage that keeps `target/` between runs can hand the scenarios a binary
 * cargo never rebuilt, which fakes a red and — worse — fakes a green after a
 * source edit. Bind the run to the bytes: always print sha256 and mtime,
 * rebuild when the binary predates its sources, and stop if it still does.
 */
function bindToBinary(): boolean {
  let info = statSync(BIN);
  let digest = fileDigest(BIN);
  console.log(`# daemon ${BIN} sha256=${digest} bytes=${info.size} mtime=${new Date(info.mtimeMs).toISOString()}`);
  if (process.env.CM_BIN) {
    console.log(`# CM_BIN override: the stale-binary rebuild is off, but the sha256 printed above hash-gates this run to ${BIN}; this binary is not asserted to be the one project/src builds`);
    return true;
  }
  const newest = newestFile(`${ROOT}/project/src`);
  if (!newest) {
    check("stale daemon binary", false, `no sources under ${ROOT}/project/src to compare against`);
    return false;
  }
  console.log(`# sources  ${newest.path} mtime=${new Date(newest.mtimeMs).toISOString()}`);
  if (info.mtimeMs >= newest.mtimeMs) {
    check("stale daemon binary", true, `binary is newer than every source (sha256=${digest})`);
    return true;
  }
  note(
    `the binary (${new Date(info.mtimeMs).toISOString()}, sha256=${digest}) predates ${newest.path} (${new Date(newest.mtimeMs).toISOString()}); rebuilding`,
  );
  const build = Bun.spawnSync({
    cmd: ["cargo", "build", "--bin", "folder-oc2d"],
    cwd: `${ROOT}/project`,
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = `${build.stdout.toString()}${build.stderr.toString()}`.trim().split("\n").slice(-3).join(" | ");
  if (build.exitCode !== 0) {
    check("stale daemon binary", false, `the rebuild failed (exit ${String(build.exitCode)}): ${output}`);
    return false;
  }
  info = statSync(BIN);
  digest = fileDigest(BIN);
  console.log(`# rebuilt  ${BIN} sha256=${digest} bytes=${info.size} mtime=${new Date(info.mtimeMs).toISOString()} (${output})`);
  const stillStale = info.mtimeMs < newest.mtimeMs;
  check(
    "stale daemon binary",
    !stillStale,
    stillStale
      ? `cargo rebuilt but ${BIN} (${new Date(info.mtimeMs).toISOString()}) is still older than ${newest.path}; the stage cannot be trusted`
      : `rebuilt from source, sha256=${digest}`,
  );
  return !stillStale;
}

function releaseBinaryCheck(): void {
  const candidates = [
    process.env.CM_RELEASE_BIN,
    `${ROOT}/project/target/release/folder-oc2d`,
    `${ROOT}/../folder/target/release/folder-oc2d`,
  ].filter((path): path is string => typeof path === "string" && existsSync(path));
  if (candidates.length === 0) {
    skip("the release build does not read FOLDER_OC2_FAULT", "no release binary was built next to the debug one; run `cargo build --release --bin folder-oc2d` in project/ and re-run");
    return;
  }
  for (const path of candidates) {
    const info = statSync(path);
    note(`release binary ${path} sha256=${fileDigest(path)} bytes=${info.size} mtime=${new Date(info.mtimeMs).toISOString()}`);
    const bytes = readFileSync(path);
    const found = bytes.includes("FOLDER_OC2_FAULT") || bytes.includes("ACP_OC2_FAULT");
    check("the release build does not read FOLDER_OC2_FAULT", !found, found ? `the string is present in ${path}` : "");
  }
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  if (!existsSync(BIN)) {
    console.log(`FAIL every scenario (no daemon at ${BIN}; build it with \`cargo build --bin folder-oc2d\` in project/)`);
    console.log("a SKIP is owed work, not a pass: the exit code is non-zero until the daemon exists");
    process.exit(1);
  }
  if (!bindToBinary()) {
    console.log(`${failures} FAILED (the scenarios were not run: the binary does not match its sources)`);
    process.exit(1);
  }
  releaseBinaryCheck();
  await scenario("C1", C1);
  await scenario("C1B", C1b);
  await scenario("C2", C2);
  await scenario("C3", C3);
  await scenario("C4", C4);
  await scenario("C5", C5);
  await scenario("C7", C7);
  console.log("");
  console.log(`# elapsed ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
  if (failures === 0 && skips === 0) {
    console.log(`PASS`);
    process.exit(0);
  }
  console.log(`${failures} FAILED${skips > 0 ? ` (${skips} SKIP)` : ""}${skips > 0 ? " — a SKIP is owed work, not a pass" : ""}`);
  process.exit(1);
}

process.on("exit", reaper);
process.on("SIGINT", () => {
  reaper();
  process.exit(130);
});

await main();
