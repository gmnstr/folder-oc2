// The r3 straddle: a 26-row exchange group whose last member falls inside the
// protected tail, with a standing summary block in front of it and no earlier
// foldable run. Before the fix the planner trimmed the run to a boundary that
// cut the group, found the group incomplete, and — the trimmed run being below
// `min_covered` — stopped with a terminal `irreducible` certificate even though
// the whole group was foldable. The fix extends the run to the group boundary
// when (and only when) the group straddles it and no earlier run is foldable.
//
// Run: bun checks/daemon-r3-straddle.ts   (builds nothing; run cargo build first,
// or name a binary with FOLDER_OC2D)
//
// Shape (slot math): after the seed folds commit, the standing summary blocks
// sit immediately ahead of the 26-row group (slots 1–26 or 2–27), and effective
// keep 3 puts `end_index` inside the group so the tail holds the group's last
// result plus two short rows. No earlier foldable run exists before the group.
//
// Reddens pre-fix: the phase-B sync answers no fold and a terminal certificate
// whose reason claims no group is left.
import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { daemonArgv } from "./daemon-args.ts";

const dir = mkdtempSync(join(tmpdir(), "acp-r3-straddle-"));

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
    const [bin, ...args] = daemonArgv(path);
    this.child = spawn(bin!, args, { stdio: ["pipe", "pipe", "pipe"] });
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

  call(request: unknown, boundMs = 8_000): Promise<any> {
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

const pad = (seed: string, chars: number) => {
  const unit = `${seed} lorem ipsum dolor sit amet `;
  return unit.repeat(Math.ceil(chars / unit.length)).slice(0, chars);
};
const user = (id: string, text: string) => ({ id, raw: { type: "user", text } });

// Phase A: seed rows that fold into the standing block(s).
const seedRows = Array.from({ length: 4 }, (_, i) => user(`msg_seed_${i}`, pad(`seed ${i}`, 2000)));

// Phase B: one 26-row exchange group (assistant + 25 results) and two short tail rows.
const GROUP_ROWS = 25;
const groupCall = {
  id: "msg_group_call",
  raw: {
    type: "assistant",
    content: Array.from({ length: GROUP_ROWS }, (_, i) => ({
      type: "tool-call",
      id: `call_${i}`,
      name: "read",
      input: { file: `group-file-${i}.txt` },
    })),
  },
};
const groupResults = Array.from({ length: GROUP_ROWS }, (_, i) => ({
  id: `msg_result_${i}`,
  raw: {
    role: "tool",
    content: [{ type: "tool-result", id: `call_${i}`, output: pad(`result ${i} groupmarker`, 2000) }],
  },
}));
const tailRows = [user("msg_tail_0", "a short closing note"), user("msg_tail_1", "and one more short row")];

const daemon = new Daemon(dir);

try {
  const first = await daemon.call({ version: 2, verb: "sync", session: "ses_r3", target_tokens: 1000, rows: seedRows });
  check("the seed rows offer a fold", !!first.fold, first.fold ?? first.terminal ?? first);

  // Fold all seed rows away so the standing summary block(s) sit immediately
  // ahead of `msg_group_call` when we test the straddling group.
  const allRows = [...seedRows, groupCall, ...groupResults, ...tailRows];
  let standing = first;
  let offeredGroup: any = null;
  for (let step = 0; step < 5; step++) {
    const span: string[] = Array.isArray(standing.fold?.span) ? standing.fold.span : [];
    if (standing.fold && (span.includes("msg_group_call") || String(standing.fold.prompt ?? "").includes("groupmarker"))) {
      offeredGroup = standing;
      break;
    }
    if (!standing.fold) break;
    const committed = await daemon.call({
      version: 2,
      verb: "commit",
      session: "ses_r3",
      fold: standing.fold.token,
      summary: `seed fold ${step}: earlier rows folded away`,
    });
    check(`seed fold ${step} commits`, committed.applied === true, committed);
    standing = await daemon.call({ version: 2, verb: "sync", session: "ses_r3", target_tokens: 4000, rows: allRows });
  }
  check(
    "the straddled group is offered as a plan instead of a terminal refusal",
    !!offeredGroup?.fold,
    offeredGroup ?? standing.terminal ?? standing,
  );
  const prompt = String(offeredGroup?.fold?.prompt ?? "");
  check("the offered plan covers the group (its marker is in the prompt)", prompt.includes("groupmarker"), prompt.slice(0, 200));
} finally {
  daemon.stop();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
