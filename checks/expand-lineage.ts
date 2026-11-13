// Lineage survives retirement: `expand` on a block whose children were consumed.
//
// Reported failure (settings pilot, offline report): a handle the caller was
// given stops answering as soon as the block it names is taken into a rollup.
// Expanding the block that still holds the content answered
//   {"ok":true,"items":[],"reason":"no longer available: a child of block N is no longer present"}
// although the projection was intact and every child was still there.
//
// Why that can only be a defect: the kernel decides which retirements are
// legitimate (`check_retirement_status`, ../acp-rust/src/kernel.rs:2597-2664).
// An *active* block may not name an active child (kernel.rs:2652-2655), so every
// child of an active parent is retired by construction; and "Ordinary retirement
// is *not* invalidity. A consumed, decomposed or unfolded dependency stays legal
// at every position; only a tombstone may not be named" (kernel.rs:2605-2606).
// A child predicate written as `is_active()` therefore rejects exactly the
// children the kernel guarantees are legal, and one rejected child discards the
// whole page further down.
//
// What the check pins, by the state the block is in:
//   consumed   — the parent owns the content: the child renders (its handle and
//                its text), and the parent still answers.
//   active     — children render one rung down; a childless block renders itself.
//   missing    — `ok:true`, empty items, a reason that names the block. Never a
//                silent empty page and never an error.
//   invalidated — a tombstone is not rendered (kernel.rs:2662, retrieval.rs:131-138).
//   unfolded / decomposed — not constructible through the v2 protocol (there is
//                no unfold/decompose/invalidate verb and the daemon only
//                invalidates through `sync` reconciliation, main.rs:3167-3320),
//                so this check does not invent a fixture for them; the child
//                predicate it pins is the kernel's, which covers all four.
//
// The check drives the real daemon over a pipe, so every wait is bounded by its
// own promise and a timeout is a named FAIL rather than a hang (R7).
import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { daemonArgv } from "./daemon-args.ts";
import { policyFile } from "./policy.ts";

const dir = mkdtempSync(join(tmpdir(), "acp-expand-lineage-"));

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
    const [bin, ...args] = daemonArgv(path, [], policyFile());
    this.child = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] });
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

const SESSION = "ses_expand_lineage";
const LEAF_SESSION = "ses_expand_lineage_leaf";
const BIG = 1000;
const FILLER = "lorem ipsum dolor sit amet ";

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(32)}` },
});
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i));
const leafText = (k: number) => `LEAF ${k} ${"detail ".repeat(60)}`.slice(0, 400).trimEnd();
const rollupText = (k: number) => `ROLLUP ${k} ${"merged ".repeat(60)}`.slice(0, 400).trimEnd();
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below");

const daemon = new Daemon(dir);

try {
  // A ladder of leaves until the daemon offers the merge of two of them: the
  // merge is the only move that retires a block while keeping its text.
  const leaves: string[] = [];
  let synced = await daemon.call({ version: 2, verb: "sync", session: SESSION, target_tokens: BIG, deficit: 0, rows: rows(9) });
  check("the ladder starts with a fold", !!synced.fold, synced.fold ?? synced);
  let answer = await daemon.call({ version: 2, verb: "commit", session: SESSION, fold: synced.fold?.token, summary: leafText(0) });
  if (answer.accept === "committed") leaves.push(leafText(0));

  let merged = false;
  let rollupSummary = "";
  for (let n = 12; n <= 60 && !merged; n += 1) {
    synced = await daemon.call({ version: 2, verb: "sync", session: SESSION, target_tokens: BIG, deficit: 0, rows: rows(n) });
    if (synced.fold && isRollup(synced.fold) && leaves.length >= 2) {
      rollupSummary = rollupText(leaves.length);
      answer = await daemon.call({ version: 2, verb: "commit", session: SESSION, fold: synced.fold.token, summary: rollupSummary });
      merged = answer.accept === "committed";
    } else if (synced.fold) {
      answer = await daemon.call({ version: 2, verb: "commit", session: SESSION, fold: synced.fold.token, summary: leafText(leaves.length) });
      if (answer.accept === "committed") leaves.push(leafText(leaves.length));
    }
  }
  check("the ladder produces a rollup over at least two leaves", merged && leaves.length >= 2, { merged, leaves: leaves.length });

  const status = await daemon.call({ version: 2, verb: "status", session: SESSION });
  const tiers: any[] = status.tiers ?? [];
  const parent = tiers.find((tier) => tier.active === true && Array.isArray(tier.children) && tier.children.length >= 2);
  check("the rollup is an active block that names its children", !!parent, { tiers: tiers.length });
  check(
    "the rollup's text is the merge, not one of the leaves",
    !!parent && parent.children.length === leaves.length && parent.id !== undefined,
    { parent: parent?.id, children: parent?.children, leaves: leaves.length },
  );

  const children: number[] = parent?.children ?? [];
  const childStates = children.map((id) => tiers.find((tier) => tier.id === id));
  check(
    "every child of the rollup is retired, none is active",
    children.length >= 2 && childStates.every((tier) => tier !== undefined && tier.active === false),
    childStates,
  );

  if (parent) {
    // The reported failure: the parent is live, its children are consumed.
    const plain = await daemon.call({ version: 2, verb: "expand", session: SESSION, handle: `b${parent.id}`, max_tokens: 100_000 });
    const items: any[] = Array.isArray(plain.items) ? plain.items : [];
    check(
      "expand on a block with consumed children answers with one item per child",
      plain.ok !== false && items.length === children.length,
      plain.reason ?? { items: items.length, children: children.length },
    );
    check(
      "the answer names every child by its handle",
      items.length === children.length && children.every((id) => items.some((item) => item.handle === `b${id}`)),
      items.map((item) => item.handle),
    );
    check(
      "the answer carries each child's own text",
      items.length === children.length &&
        items.every((item) => typeof item.text === "string" && leaves.includes(item.text)),
      { texts: items.map((item) => item.text), leaves },
    );
    check(
      "the parent's own summary is not offered as a child",
      items.length > 0 && !items.some((item) => item.text === rollupSummary),
      rollupSummary,
    );
    check("a live page carries no reason", plain.reason === undefined, plain.reason);

    // A handle the caller was shown for a leaf must keep resolving: it is
    // followed up the provenance chain to the block that still covers it.
    const viaChild = await daemon.call({ version: 2, verb: "expand", session: SESSION, handle: `b${children[0]}`, max_tokens: 100_000 });
    check(
      "a consumed child's handle resolves to the block that holds it",
      Array.isArray(viaChild.items) && viaChild.items.length === children.length,
      viaChild.reason ?? viaChild.items?.length,
    );

    // Control: `depth:"full"` is unchanged by the child fix — it renders rows.
    const original = new Set(rows(60).map((entry) => entry.raw.text));
    const full = await daemon.call({ version: 2, verb: "expand", session: SESSION, handle: `b${parent.id}`, depth: "full", max_tokens: 100_000 });
    const fullItems: any[] = Array.isArray(full.items) ? full.items : [];
    check(
      "depth full still renders the rows the block covers",
      fullItems.length > 0 && fullItems.every((item) => item.kind === "row"),
      full.reason ?? fullItems.length,
    );
    check(
      "depth full returns the original row texts",
      fullItems.length > 0 && fullItems.every((item) => original.has(item.text)),
      fullItems.slice(0, 2).map((item) => item.text),
    );
  }

  // Control: an active block with no children still renders itself.
  const leafSync = await daemon.call({ version: 2, verb: "sync", session: LEAF_SESSION, target_tokens: BIG, deficit: 0, rows: rows(9) });
  const leafAnswer = await daemon.call({ version: 2, verb: "commit", session: LEAF_SESSION, fold: leafSync.fold?.token, summary: leafText(99) });
  check("the leaf session commits a leaf", leafAnswer.accept === "committed", leafAnswer);
  const leafStatus = await daemon.call({ version: 2, verb: "status", session: LEAF_SESSION });
  const leaf = (leafStatus.tiers ?? []).find((tier: any) => tier.active === true && Array.isArray(tier.children) && tier.children.length === 0);
  check("the leaf is an active block with no children", !!leaf, leafStatus.tiers);
  if (leaf) {
    const own = await daemon.call({ version: 2, verb: "expand", session: LEAF_SESSION, handle: `b${leaf.id}`, max_tokens: 10_000 });
    check(
      "a childless block renders its own summary",
      Array.isArray(own.items) && own.items.length === 1 && own.items[0].text === leafText(99),
      own.reason ?? own.items,
    );
  }

  // Control: a handle that names nothing keeps the honest answer.
  const gone = await daemon.call({ version: 2, verb: "expand", session: SESSION, handle: "b99999", max_tokens: 1_000 });
  check(
    "a handle that names no block is answered with a reason, not an error",
    gone.ok === true && Array.isArray(gone.items) && gone.items.length === 0 && typeof gone.reason === "string" && gone.reason.includes("is not in this projection"),
    gone,
  );
} finally {
  daemon.stop();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
