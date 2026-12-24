// A split tool call keeps its arguments through a fold: the summary prompt, a full
// expansion and a search behind the summary all show them. The result repeats
// nothing of the arguments, so only the call row can supply them.
//
// Run: bun checks/split-call-recall.ts   (builds nothing; run cargo build first)
//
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

const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`;
const dir = mkdtempSync(join(tmpdir(), "acp-split-call-"));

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

// The argument is unique and occurs nowhere else in the rows.
const ARGUMENT = "zq41-argument.txt";
const padding = (i: number) => `row ${i} ${"lorem ipsum dolor sit amet ".repeat(60)}`;
const rows = [
  user("msg_000", padding(0)),
  {
    id: "msg_001",
    raw: {
      type: "assistant",
      content: [{ type: "tool-call", id: "call_9", name: "read", input: { file: ARGUMENT } }],
    },
  },
  {
    id: "msg_002",
    raw: { role: "tool", content: [{ type: "tool-result", id: "call_9", output: "a very large result" }] },
  },
  ...Array.from({ length: 9 }, (_, i) => user(`msg_${String(i + 3).padStart(3, "0")}`, padding(i + 3))),
];

const daemon = new Daemon(dir);

try {
  const first = await daemon.call({ version: 2, verb: "sync", session: "ses_split", target_tokens: 1000, rows });
  check("the daemon offers a fold over the split exchange", !!first.fold, first.fold ?? first);
  const prompt = String(first.fold?.prompt ?? "");
  check("the summary prompt carries the call's argument", prompt.includes(ARGUMENT), prompt.slice(0, 200));

  const folded = await daemon.call({ version: 2, verb: "commit", session: "ses_split", fold: first.fold?.token, summary: "one read of a file, with its result" });
  check("the fold commits", folded.applied === true, folded);

  const after = await daemon.call({ version: 2, verb: "status", session: "ses_split" });
  const block = (after.tiers ?? []).find((entry: any) => entry.active !== false);
  check("status names the block that stands for the rows", !!block, after.tiers);

  const expanded = await daemon.call({ version: 2, verb: "expand", session: "ses_split", handle: `b${block?.id}`, depth: "full", max_tokens: 100_000 });
  const expandedText = JSON.stringify(expanded.items ?? []);
  check("a full expansion carries the call's argument", expandedText.includes(ARGUMENT), expandedText.slice(0, 200));

  const searched = await daemon.call({ version: 2, verb: "search", session: "ses_split", query: "zq41", scope: "behind_summary", max_results: 10 });
  const matches: any[] = searched.matches ?? [];
  check("a search behind the summary finds the argument", matches.length > 0 && JSON.stringify(matches).includes(ARGUMENT), searched);
} finally {
  daemon.stop();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
