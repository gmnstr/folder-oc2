// Retrieval and gate ergonomics over the real daemon (protocol v2, additive fields).
//
// Covers: `expand` with `start_id`/`end_id` (range cut, paging, refusals), the active
// block list an unknown handle is refused with, `search` with `scope`, the `block_list`
// and `gate` fields of `status`, and the agreement between the gate verdict and what the
// next `sync` does in four situations: nothing to fold, below the pressure band, due, and a
// standing proposal. Every wait is bounded, so a stall is a named FAIL, not a hang.
import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { SHIPPED_SETTINGS } from "./daemon-args.ts";

const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`;
const dir = mkdtempSync(join(tmpdir(), "acp-ergonomics-"));

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  }
}

class Daemon {
  private child: ChildProcessByStdio<Writable, Readable, Readable>;
  private buffer = "";
  private pending: Array<(line: string) => void> = [];

  constructor(path: string) {
    this.child = spawn(BIN, [path, "--settings", SHIPPED_SETTINGS], { stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      let at = this.buffer.indexOf("\n");
      while (at >= 0) {
        const line = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);
        const waiter = this.pending.shift();
        if (waiter) waiter(line);
        at = this.buffer.indexOf("\n");
      }
    });
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", () => {});
  }

  call(request: unknown, boundMs = 10_000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = this.pending.filter((waiter) => waiter !== settle);
        reject(new Error(`the daemon did not answer within ${boundMs} ms`));
      }, boundMs);
      const settle = (line: string) => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(line));
        } catch (error) {
          reject(new Error(`the daemon's reply is not JSON: ${String(error)}`));
        }
      };
      this.pending.push(settle);
      this.child.stdin.write(`${JSON.stringify(request)}\n`);
    });
  }

  stop(): void {
    this.child.kill("SIGKILL");
  }
}

function user(id: string, text: string) {
  return { id, raw: { type: "user", text } };
}

// Rows `msg_000`.. with the text a human would see: "row <i> lorem ...".
function material(count: number, repeat = 60) {
  return Array.from({ length: count }, (_, i) =>
    user(`msg_${String(i).padStart(3, "0")}`, `row ${i} ${"lorem ipsum dolor sit amet ".repeat(repeat)}`),
  );
}

// Host id `msg_NNN` is sequence `row:N+1` in the daemon's handles.
const handleOf = (id: string) => `row:${Number(id.slice(4)) + 1}`;
const idOf = (handle: string) => `msg_${String(Number(handle.slice(4)) - 1).padStart(3, "0")}`;

const daemon = new Daemon(dir);
const session = "ses_ergonomics";

async function gate(name: string): Promise<any> {
  const status = await daemon.call({ version: 2, verb: "status", session: name });
  return { status, gate: status.gate ?? {} };
}

try {
  // --- the gate, situation 1: below the pressure band ------------------------------------
  // Two small rows against a large target: nothing is due and the gate says so.
  const small = material(2, 2);
  const quiet = await daemon.call({ version: 2, verb: "sync", session: "ses_gate_quiet", target_tokens: 100_000, rows: small });
  const quietGate = await gate("ses_gate_quiet");
  check("below the band the sync offers no fold", quiet.fold == null, quiet.fold ?? null);
  check("below the band the gate is closed as within budget", quietGate.gate.open === false && quietGate.gate.code === "within_budget", quietGate.gate);
  check("the gate line names the numbers it judged", typeof quietGate.gate.line === "string" && quietGate.gate.line.length > 0, quietGate.gate);
  check("the status block_list is empty before any fold", Array.isArray(quietGate.status.block_list) && quietGate.status.block_list.length === 0, quietGate.status.block_list);

  // --- the gate, situation 2: nothing to fold ----------------------------------------------
  // One row far over the window: no span can be formed, so the history is irreducible.
  const lone = [user("msg_000", `row 0 ${"lorem ipsum dolor sit amet ".repeat(4_000)}`)];
  const stuck = await daemon.call({ version: 2, verb: "sync", session: "ses_gate_stuck", target_tokens: 1_000, rows: lone });
  const stuckGate = await gate("ses_gate_stuck");
  // The sync may still tidy the one row with a structural digest; what matters is that it
  // offers no fold, and that the gate closes with the reason the planner found nothing.
  const syncOffersNothing = stuck.fold == null && (stuck.terminal == null || stuck.terminal.kind === "irreducible");
  check("a single row over the window offers no fold at sync", syncOffersNothing, stuck.terminal ?? stuck.fold);
  check("and the gate says the same reason", stuckGate.gate.open === false && stuckGate.gate.code === "irreducible", stuckGate.gate);

  // --- the gate, situations 3 and 4: due, then a standing proposal --------------------------
  const rows = material(12);
  const due = await daemon.call({ version: 2, verb: "sync", session, target_tokens: 1_000, rows });
  check("the daemon offers a fold to the ergonomics session", !!due.fold?.token, due.fold ?? due);
  const dueGate = await gate(session);
  check("due: the gate is open with the pressure trigger the sync acted on", dueGate.gate.open === true && dueGate.gate.trigger === "pressure_threshold", dueGate.gate);

  const sources: string[] = (due.fold.sources ?? []).map(String);
  const again = await daemon.call({ version: 2, verb: "sync", session, target_tokens: 1_000, rows });
  check("standing: the next sync re-offers the same fold", again.fold?.token === due.fold.token, again.fold ?? again);
  const standingGate = await gate(session);
  check("standing: the gate is open and says a proposal waits for its answer", standingGate.gate.open === true && String(standingGate.gate.line).includes("lease"), standingGate.gate);

  // --- commit, then the block list and the block-scoped retrieval --------------------------
  const committed = await daemon.call({ version: 2, verb: "commit", session, fold: due.fold.token, summary: `${sources.length} rows in order, verbatim` });
  check("the fold commits", committed.applied === true, committed);

  const after = await daemon.call({ version: 2, verb: "status", session });
  check("status keeps blocks as a count", typeof after.blocks === "number", after.blocks);
  const listed = (after.block_list ?? []).find((entry: any) => /^b\d+$/.test(entry.handle));
  check("status lists the active block with a title and its first and last row id", !!listed && listed.first_id === sources[0] && listed.last_id === sources[sources.length - 1] && typeof listed.title === "string" && listed.title.length > 0, listed);
  const blockHandle: string = listed?.handle ?? "b1";

  const full = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, depth: "full", max_tokens: 100_000 });
  const covered: string[] = (full.items ?? []).map((item: any) => item.handle);
  check("the block's full page names every covered row", covered.length === sources.length, { covered: covered.length, sources: sources.length });

  // A range inside the block: only covered rows, in order, byte-equal to the sent rows.
  const startId = sources[1];
  const endId = sources[3];
  const cut = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, depth: "full", start_id: startId, end_id: endId, max_tokens: 100_000 });
  const cutHandles = (cut.items ?? []).map((item: any) => item.handle);
  check("a range returns exactly the covered rows inside it, in order", JSON.stringify(cutHandles) === JSON.stringify([handleOf(sources[1]), handleOf(sources[2]), handleOf(sources[3])]), { cutHandles });
  const sent = new Map(rows.map((row) => [row.id, row.raw.text]));
  const restoredEqual = (cut.items ?? []).every((item: any) => item.text === sent.get(idOf(item.handle)));
  check("each restored row is byte-equal to the row that was sent", restoredEqual && (cut.items ?? []).length === 3, cut.items?.map((item: any) => item.text.slice(0, 40)));

  // Paging walks the range one row at a time.
  const pageOne = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, depth: "full", start_id: startId, end_id: endId, max_tokens: 1, page: 1 });
  const pageTwo = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, depth: "full", start_id: startId, end_id: endId, max_tokens: 1, page: 2 });
  check("paging across a range returns one row per page", pageOne.items?.length === 1 && pageTwo.items?.length === 1 && pageOne.pages === 3, { pages: pageOne.pages });
  check("and the second page is the second row of the range", pageTwo.items?.[0]?.handle === handleOf(sources[2]), pageTwo.items?.[0]);

  // Refusals, each a bad_request with a clear message.
  const onRow = await daemon.call({ version: 2, verb: "expand", session, handle: "row:2", start_id: startId, end_id: endId });
  check("a range on a row handle is refused", onRow.ok === false && onRow.error?.code === "bad_request", onRow);
  const unknownId = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, start_id: "msg_999" });
  check("an unknown row id is refused", unknownId.ok === false && unknownId.error?.code === "bad_request", unknownId);
  const reversed = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, start_id: sources[3], end_id: sources[1] });
  check("a start after the end is refused", reversed.ok === false && reversed.error?.code === "bad_request", reversed);
  const notCovered = material(12).map((row) => row.id).find((id) => !sources.includes(id));
  if (notCovered) {
    const foreign = await daemon.call({ version: 2, verb: "expand", session, handle: blockHandle, start_id: notCovered });
    check("a row the block does not cover is refused", foreign.ok === false && foreign.error?.code === "bad_request", foreign);
  }

  // An unknown block handle is refused with the active blocks and their titles.
  const unknownBlock = await daemon.call({ version: 2, verb: "expand", session, handle: "b999", depth: "full" });
  check("an unknown block handle lists the active blocks", String(unknownBlock.reason ?? "").includes("active blocks: b"), unknownBlock.reason);

  // --- search scope -----------------------------------------------------------------------
  const behind = await daemon.call({ version: 2, verb: "search", session, query: "lorem ipsum", scope: "behind_summary", max_results: 50 });
  check("behind_summary search labels its answer", behind.scope === "behind_summary" && Array.isArray(behind.matches) && behind.matches.length > 0, behind);
  check("every behind_summary hit is a row the block covers", (behind.matches ?? []).every((hit: any) => sources.includes(idOf(hit.handle))), behind.matches?.map((hit: any) => hit.handle));
  const plain = await daemon.call({ version: 2, verb: "search", session, query: "lorem ipsum", max_results: 3 });
  check("an absent scope keeps the live search shape", plain.scope === undefined && Array.isArray(plain.matches), plain);
  const badScope = await daemon.call({ version: 2, verb: "search", session, query: "lorem ipsum", scope: "everything" });
  check("an unknown scope is refused and names the known value", badScope.ok === false && badScope.error?.code === "bad_request" && String(badScope.error?.detail ?? "").includes("behind_summary"), badScope);
} finally {
  daemon.stop();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
