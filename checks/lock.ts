// The state directory is one daemon's. Two would interleave journal writes, and a
// journal two processes append to is not a log — so the second daemon must say so
// and leave, rather than start, take the directory and answer half the requests.
//
// This check fails if the lock is removed: without it B starts, answers `status`
// and the fourth assertion (`and B is not running`) has nothing to be true about.
//
// Bounds (R7): every wait is bounded and every failure names itself, so a daemon
// that hangs is a red line here rather than a stuck check.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SHIPPED_SETTINGS } from "./daemon-args.ts";

const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`;
const BOUND_MS = 10_000;

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
  if (!ok) failures += 1;
}

type Reply = Record<string, any>;
type Daemon = { proc: ReturnType<typeof spawn>; next: () => Promise<Reply>; exited: Promise<{ code: number | null; stderr: string; stdout: string }> };

function start(dir: string, extra: string[] = []): Daemon {
  const proc = spawn(BIN, [dir, "--settings", SHIPPED_SETTINGS, ...extra], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  let stderr = "";
  let stdout = "";
  const queue: string[] = [];
  const waiting: Array<(line: string) => void> = [];
  proc.stdout!.setEncoding("utf8");
  proc.stdout!.on("data", (chunk: string) => {
    stdout += chunk;
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      const next = waiting.shift();
      if (next) next(line);
      else queue.push(line);
    }
  });
  proc.stderr!.setEncoding("utf8");
  proc.stderr!.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const exited = new Promise<{ code: number | null; stderr: string; stdout: string }>((resolve) => {
    proc.on("exit", (code) => resolve({ code, stderr, stdout }));
  });
  const next = () =>
    new Promise<Reply>((resolve) => {
      const take = (line: string) => resolve(JSON.parse(line));
      const queued = queue.shift();
      if (queued !== undefined) take(queued);
      else waiting.push(take);
    });
  return { proc, next, exited };
}

function bounded<T>(what: string, work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${what} did not answer within ${BOUND_MS} ms`)), BOUND_MS),
    ),
  ]);
}

async function ask(daemon: Daemon, request: Record<string, unknown>): Promise<Reply> {
  daemon.proc.stdin!.write(`${JSON.stringify({ version: 2, ...request })}\n`);
  return bounded(String(request.verb ?? "request"), daemon.next());
}

const dir = mkdtempSync(join(tmpdir(), "acp-lock-"));
const first = start(dir);
try {
  // A status reply is about one session, so the session has to exist: one sync
  // with a row is enough, and it is also what writes the first journal bytes.
  const seeded = await ask(first, {
    verb: "sync",
    session: "ses_lock",
    target_tokens: 1_000,
    deficit: 0,
    rows: [{ id: "msg_000", raw: { type: "user", text: "the first row" } }],
  });
  check("the daemon accepts a sync", seeded.ok === true, JSON.stringify(seeded).slice(0, 160));
  const status = await ask(first, { verb: "status", session: "ses_lock" });
  check("the daemon answers status", status.ok === true && status.verb === "status", JSON.stringify(status).slice(0, 160));
  check(
    "and names the directory it opened as an absolute path",
    typeof status.state_dir === "string" && status.state_dir === dir,
    `state_dir=${JSON.stringify(status.state_dir)}`,
  );
  check(
    "and names the lock it holds",
    status.lock?.held === true && typeof status.lock?.path === "string" && status.lock.path.endsWith("/.lock"),
    JSON.stringify(status.lock ?? null),
  );
  check("and the lock file exists", existsSync(join(dir, ".lock")), join(dir, ".lock"));
  const note = readFileSync(join(dir, ".lock"), "utf8");
  check("and carries the pid that took it", /pid \d+/.test(note), JSON.stringify(note.trim()));

  // The claim this check exists for: a second daemon on the same directory refuses
  // and exits, and it refuses *before* it answers anything.
  const second = start(dir);
  const verdict = await bounded("the second daemon", second.exited);
  second.proc.kill();
  check(
    "a second daemon on the same state directory exits non-zero",
    verdict.code !== null && verdict.code !== 0,
    `code=${verdict.code}`,
  );
  check(
    "and says why in a word a caller can match on",
    verdict.stderr.includes("state_dir_locked"),
    JSON.stringify(verdict.stderr.trim().slice(0, 200)),
  );
  check(
    "and names the directory it could not take",
    verdict.stderr.includes(dir),
    JSON.stringify(verdict.stderr.trim().slice(0, 200)),
  );
  // The refusal has to be silent on the reply stream: a caller that sent a request
  // first must not read a JSON line and mistake it for an answer. Asserting only
  // "exit code is not zero" would restate the assertion above it and could never
  // fail; what is checked here is the stdout the process actually produced.
  const answered = verdict.stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .filter((line) => {
      try {
        JSON.parse(line);
        return true;
      } catch {
        return false;
      }
    });
  check(
    "and never answers a request",
    answered.length === 0,
    `replies=${JSON.stringify(answered.slice(0, 1))} stdout=${JSON.stringify(verdict.stdout.slice(0, 80))}`,
  );

  // The first daemon is unaffected by the refusal.
  const again = await ask(first, { verb: "status", session: "ses_lock" });
  check("the daemon that holds the lock still answers", again.ok === true && again.lock?.held === true);

  // And the lock is released when the holder exits, not by anything cleaning up
  // the file: the same bytes are still on disk when the third daemon takes it.
  first.proc.stdin!.end();
  const held = await bounded("the first daemon", first.exited);
  check("the holder exits on EOF", held.code === 0, `code=${held.code}`);
  check("and the lock file is still there afterwards", existsSync(join(dir, ".lock")));
  const third = start(dir);
  try {
    await ask(third, {
      verb: "sync",
      session: "ses_lock",
      target_tokens: 1_000,
      deficit: 0,
      rows: [{ id: "msg_000", raw: { type: "user", text: "the first row" } }],
    });
    const reclaimed = await ask(third, { verb: "status", session: "ses_lock" });
    check("a third daemon takes the directory once the first has gone", reclaimed.ok === true && reclaimed.lock?.held === true);
  } finally {
    third.proc.kill();
  }
} catch (error) {
  check(`${String(error)}`, false);
} finally {
  first.proc.kill();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
