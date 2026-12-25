// C10b/E5 harness — per-sync cost at a realistic history size.
//
//   bun tools/bench/sync-p95.ts --bin project/target/debug/folder-oc2d \
//     --mib 5 --sessions 1 --calls 30 --limit 200000
//
// One daemon, `--sessions` resident sessions, each call re-sending the FULL history
// (what the shim does: rowsOf(session.context()) is the whole visible history), so
// the daemon sees the steady state a real conversation reaches at that size. The
// number this prints is the one the E5 gate is stated in: p95 milliseconds per sync
// at 5 MiB rendered, one session against 250 ms.
//
// It lives in the repository rather than in a scratch directory because a gate whose
// harness cannot be re-run is a claim, not a measurement.

const argv = process.argv.slice(2);
const arg = (name: string, fallback?: string): string => {
  const at = argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < argv.length) return argv[at + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
};

const BIN = arg("bin", "project/target/debug/folder-oc2d");
const MIB = Number(arg("mib", "5"));
const SESSIONS = Number(arg("sessions", "1"));
const CALLS = Number(arg("calls", "30"));
const LIMIT = Number(arg("limit", "200000"));
const ROW_CHARS = Number(arg("row-chars", "4000"));

const state = `/tmp/work/e5-p95-${MIB}m-s${SESSIONS}-${process.pid}`;
await Bun.$`rm -rf ${state}`.quiet();
await Bun.$`mkdir -p ${state}`.quiet();

// A rendered history of about `MIB` mebibytes, in rows the host would really send.
const rows: Array<{ id: string; raw: unknown }> = [];
const target = MIB * 1024 * 1024;
let rendered = 0;
for (let i = 0; rendered < target; i += 1) {
  rows.push({ id: `msg_${String(i).padStart(5, "0")}`, raw: { type: "user", text: "x".repeat(ROW_CHARS) } });
  rendered += ROW_CHARS;
}
const measured = { chars: rendered, tokens: Math.ceil(rendered / 4), messages: rows.length };

const proc = Bun.spawn({
  cmd: [BIN, state],
  stdin: "pipe",
  stdout: "pipe",
  stderr: "ignore",
});
const writer = proc.stdin as import("bun").FileSink;
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();
const decoder = new TextDecoder();
let buffered = "";

async function readLine(): Promise<string> {
  for (;;) {
    const at = buffered.indexOf("\n");
    if (at >= 0) {
      const line = buffered.slice(0, at);
      buffered = buffered.slice(at + 1);
      return line;
    }
    const { value, done } = await reader.read();
    if (done) throw new Error("the daemon closed before answering");
    buffered += decoder.decode(value, { stream: true });
  }
}

async function sync(session: string): Promise<number> {
  const body = JSON.stringify({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows, measured });
  const started = performance.now();
  writer.write(`${body}\n`);
  await writer.flush();
  const reply = JSON.parse(await readLine());
  const elapsed = performance.now() - started;
  if (reply.ok === false) throw new Error(`sync refused: ${JSON.stringify(reply.error ?? reply)}`);
  return elapsed;
}

const names = Array.from({ length: SESSIONS }, (_, i) => `ses_e5_s${SESSIONS}_${i + 1}`);
for (const name of names) await sync(name); // warm: each session bootstraps its store

const samples: number[] = [];
for (let call = 0; call < CALLS; call += 1) {
  for (const name of names) samples.push(await sync(name));
}
writer.end();
await proc.exited;

samples.sort((a, b) => a - b);
const at = (p: number) => samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))];
const round = (v: number) => Math.round(v * 10) / 10;
console.log(
  JSON.stringify({
    mib: MIB,
    sessions: SESSIONS,
    calls: CALLS,
    rows: rows.length,
    rendered_MiB: round(rendered / (1024 * 1024)),
    p50_ms: round(at(50)),
    p95_ms: round(at(95)),
    max_ms: round(samples[samples.length - 1]),
    samples: samples.length,
  }),
);
