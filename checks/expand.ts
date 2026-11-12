// Retrieval verbs: `expand` and `search` (protocol v2, read-only).
//
// Plan clauses: C7 / PROTOCOL-V2.md "Retrieval verbs" — expand {handle, depth,
// page, max_tokens} and search {query, max_results} are read-only, and
// `depth:"full"` must equal the original row rendering byte for byte while the
// block is current (G5). An unresolvable handle is not an error: the reply is
// `ok:true` with `items: []` and a `reason` starting "no longer available: ".
//
// The check drives the real daemon over a pipe, so every wait is bounded by its
// own promise and a timeout is a named FAIL rather than a hang (R7).
import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { SHIPPED_SETTINGS } from "./daemon-args.ts";

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`;
const dir = mkdtempSync(join(tmpdir(), "acp-expand-"));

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

  call(request: unknown, boundMs = 5_000): Promise<any> {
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

const rows = Array.from({ length: 12 }, (_, i) =>
  user(`msg_${String(i).padStart(3, "0")}`, `row ${i} ${"lorem ipsum dolor sit amet ".repeat(60)}`),
);

const daemon = new Daemon(dir);
const state = join(dir, "state");

try {
  // A window small enough that a fold is due: 12 rows of ~1,300 characters are
  // ~3,900 tokens against a 1,000-token window.
  const first = await daemon.call({ version: 2, verb: "sync", session: "ses_expand", target_tokens: 1000, rows });
  check("the daemon offers a fold to expand", !!first.fold, first.fold ?? first);
  check("the reply states where it stands", first.state === "over" || first.state === "within", first.state);

  // PROTOCOL-V2: `sources` is the covered set; `span` is the two-id descriptor, so
  // the row count comes from `sources` and the descriptor is checked against it.
  const sources: string[] = Array.isArray(first.fold?.sources) ? first.fold.sources.map(String) : [];
  const span: string[] = Array.isArray(first.fold?.span) ? first.fold.span.map(String) : [];
  check(
    "the fold's span descriptor bounds its covered sources",
    sources.length === 0 ? span.length === 0 : span.length === 2 && span[0] === sources[0] && span[1] === sources[sources.length - 1],
    { span, covered: sources.length },
  );

  const folded = await daemon.call({ version: 2, verb: "commit", session: "ses_expand", fold: first.fold.token, summary: sources.length + " rows in order, verbatim" });
  check("the fold commits", folded.applied === true, folded);

  const after = await daemon.call({ version: 2, verb: "status", session: "ses_expand" });
  const block = (after.tiers ?? []).find((entry: any) => entry.active !== false);
  check("status names the block that stands for the rows", !!block, after.tiers);

  // --- G5: a full expansion is the original row rendering, byte for byte -------
  const expanded = await daemon.call({ version: 2, verb: "expand", session: "ses_expand", handle: `b${block?.id}`, depth: "full", max_tokens: 100_000 });
  const items: any[] = expanded.items ?? [];
  check("expand names every row the block covers", items.length === sources.length, {
    items: items.length,
    sources: sources.length,
    span: span.length,
  });
  const bySeq = new Map(items.map((item) => [item.handle, item.text]));
  const originals = new Map(
    rows.map((row, index) => [`row:${index + 1}`, row.raw.text]),
  );
  let compared = 0;
  let unequal: any = null;
  for (const [handle, text] of bySeq) {
    const original = originals.get(handle as string);
    if (original === undefined) continue;
    compared += 1;
    if (original !== text) unequal = { handle, got: String(text).slice(0, 80), wanted: original.slice(0, 80) };
  }
  check("the full expansion equals the original rendering byte for byte", compared > 0 && unequal === null, { unequal, items: [...bySeq].map(([h, t]) => [h, String(t).length]) });

  // --- every handle form the system renders is accepted (R9) ----------------
  const spellings = [`blk:${block?.id}`, `b${block?.id}`, `row:1`, "1"];
  for (const spelling of spellings) {
    const answer = await daemon.call({ version: 2, verb: "expand", session: "ses_expand", handle: spelling, depth: "full", max_tokens: 100_000 });
    check(
      `the handle ${spelling} resolves`,
      answer.ok === true && (answer.items ?? []).length > 0,
      { items: (answer.items ?? []).length, reason: answer.reason },
    );
  }

  // --- an unknown handle is a plain answer, not a failure --------------------
  const unknown = await daemon.call({ version: 2, verb: "expand", session: "ses_expand", handle: "b999", depth: "full" });
  check("an unknown block handle is refused in its own terms", unknown.ok === true && Array.isArray(unknown.items) && unknown.items.length === 0, unknown);
  check("and the reason says it can no longer be had", String(unknown.reason ?? "").startsWith("no longer available: "), unknown.reason);

  const unknownRow = await daemon.call({ version: 2, verb: "expand", session: "ses_expand", handle: "row:99999", depth: "full" });
  check("an unknown row handle is answered the same way", unknownRow.ok === true && (unknownRow.items ?? []).length === 0, unknownRow);
  // "Never panicked" is not a claim a reply can make about itself. What it means
  // operationally, and what is asserted here, is that the daemon answers a further
  // verb in its own terms after two retrievals it could not resolve — a panicked
  // process answers nothing (PROTOCOL-V2.md:94: an unresolvable handle is a plain
  // `ok:true` reply, and both retrieval verbs are read-only).
  const alive = await daemon.call({ version: 2, verb: "status", session: "ses_expand" });
  check(
    "the daemon still answers its next verb after two retrievals it could not resolve",
    alive.ok === true && Number(alive.active_blocks) >= 1 && Array.isArray(alive.tiers),
    `ok=${String(alive.ok)} active_blocks=${String(alive.active_blocks)} ` +
      `tiers=${Array.isArray(alive.tiers) ? alive.tiers.length : "none"}`,
  );

  // --- search ----------------------------------------------------------------
  const found = await daemon.call({ version: 2, verb: "search", session: "ses_expand", query: "lorem ipsum", max_results: 3 });
  check("search finds rows that mention the query", Array.isArray(found.matches) && found.matches.length > 0 && found.matches.length <= 3, found.matches?.length);
  check("a match carries a handle and a bounded excerpt", found.matches.every((match: any) => typeof match.handle === "string" && String(match.excerpt ?? "").length < 400), found.matches?.[0]);

  const missing = await daemon.call({ version: 2, verb: "search", session: "ses_expand", query: "zzzz-no-such-text" });
  check("search with no match is an empty list, not an error", missing.ok === true && (missing.matches ?? []).length === 0, missing);

  const empty = await daemon.call({ version: 2, verb: "search", session: "ses_expand", query: "" });
  check("an empty query is a bad request", empty.ok === false && empty.error?.code === "bad_request", empty);
} finally {
  daemon.stop();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
