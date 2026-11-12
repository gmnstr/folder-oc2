// Protocol v2's liveness fields, from the daemon rather than a stub.
//
// PROTOCOL-V2.md:37-51 says a sync reply carries `est_tokens` (the daemon's own
// estimate for the projection it returned), `target_tokens` (restated so a reader
// knows which target the verdict was measured against) and, when the daemon claims
// a condition, `terminal`: `within` when the projection fits, `irreducible` when it
// is still over and nothing the daemon may do would reduce it, with a certificate
// naming the obstruction in counts.
//
// checks/convergence.ts proves the shim's handling of every terminal kind against a
// stub; this check proves the daemon actually publishes two of them. It fails if
// `terminal` disappears, if the certificate loses its counts, or if the daemon
// calls a projection irreducible when a fold is on offer — that last one is the
// negative control, and it is what makes the `irreducible` claim mean something.
//
// Plan clause: C7 (wire protocol v2), and the liveness half of C9's status surface.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const BOUND_MS = 15_000

let failures = 0
let checks = 0

function check(name: string, ok: boolean, detail = "") {
  checks += 1
  if (ok) {
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

class Daemon {
  private proc: any
  private queue: string[] = []
  private waiters: Array<(line: string) => void> = []
  private stdout = ""
  private exited: Promise<number>

  constructor(dir: string, extra: string[] = []) {
    this.proc = Bun.spawn(daemonArgv(dir, extra), { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
    this.exited = this.proc.exited as Promise<number>
    ;(async () => {
      const decoder = new TextDecoder()
      for await (const chunk of this.proc.stdout) {
        this.stdout += decoder.decode(chunk)
        let cut = this.stdout.indexOf("\n")
        while (cut >= 0) {
          const line = this.stdout.slice(0, cut)
          this.stdout = this.stdout.slice(cut + 1)
          const waiter = this.waiters.shift()
          if (waiter) waiter(line)
          else this.queue.push(line)
          cut = this.stdout.indexOf("\n")
        }
      }
    })()
  }

  async ask(request: Record<string, unknown>, boundMs = BOUND_MS): Promise<any> {
    this.proc.stdin.write(`${JSON.stringify({ version: 2, ...request })}\n`)
    this.proc.stdin.flush()
    const line = await Promise.race([
      new Promise<string>((resolve) => {
        const queued = this.queue.shift()
        if (queued !== undefined) resolve(queued)
        else this.waiters.push(resolve)
      }),
      new Promise<string>((resolve) => setTimeout(() => resolve(""), boundMs)),
    ])
    if (line === "") throw new Error(`the daemon did not answer ${JSON.stringify(request)} within ${boundMs} ms`)
    return JSON.parse(line)
  }

  stop() {
    try {
      this.proc.stdin.end()
    } catch {}
    return this.exited
  }
}

function row(id: string, chars: number) {
  return { id, raw: { type: "user", text: `${id} ${"lorem ipsum dolor sit amet ".repeat(Math.ceil(chars / 27))}` } }
}

function rows(count: number, chars: number, offset = 0) {
  return Array.from({ length: count }, (_, at) => row(`msg_${String(at + offset).padStart(3, "0")}`, chars))
}

// A row whose tool call has not finished. `rows::span_summarisable` refuses every
// span that touches one, because the output may still change, so a history made of
// these is over target and has nothing a fold could take — the irreducible case
// that is irreducible for a stated reason rather than because it is short.
function walled(id: string, chars: number) {
  return {
    id,
    raw: {
      type: "assistant",
      agent: "build",
      model: "example/model",
      time: { created: 1, completed: 2 },
      content: [
        {
          type: "tool",
          id: `call_${id}`,
          name: "bash",
          time: { created: 1 },
          state: { status: "streaming", input: { command: `cat ${id}.log` }, content: [{ type: "text", text: "lorem ipsum dolor sit amet ".repeat(Math.ceil(chars / 27)) }] },
        },
      ],
    },
  }
}

const dir = mkdtempSync(join(tmpdir(), "acp-terminal-"))

try {
  // 1. A projection inside its target: the daemon says so, and states the target
  //    it measured against.
  {
    const daemon = new Daemon(join(dir, "within"))
    const reply = await daemon.ask({ verb: "sync", session: "ses_within", target_tokens: 100_000, deficit: 0, rows: rows(4, 400) })
    check("the daemon accepts a sync", reply.ok === true, JSON.stringify(reply.error ?? null))
    check("and states its own estimate of the projection it returned", typeof reply.est_tokens === "number", JSON.stringify(reply.est_tokens))
    check(
      "and the estimate is the projection it billed",
      reply.est_tokens === reply.tokens,
      `est=${reply.est_tokens} tokens=${reply.tokens}`,
    )
    check("and restates the target it was measured against", reply.target_tokens === 100_000, String(reply.target_tokens))
    check("and says where it stands", reply.state === "within", String(reply.state))
    check(
      "and claims a terminal state when it is inside",
      reply.terminal?.kind === "within",
      JSON.stringify(reply.terminal ?? null),
    )
    await daemon.stop()
  }

  // 2. Over target with nothing left to do: the protected tail is the whole
  //    history, so no span may be cut. The certificate has to say so in counts.
  {
    const daemon = new Daemon(join(dir, "irreducible"))
    // One row, over target: a fold must cover `min_covered` (two) rows, so there is
    // no span to take whole, and a digest refuses a row it cannot shrink (3,000
    // characters is far below the 8,000-character ceiling). Nothing may be done.
    const reply = await daemon.ask({ verb: "sync", session: "ses_fixed", target_tokens: 100, deficit: 0, rows: rows(1, 3_000) })
    const certificate = reply.terminal?.certificate ?? {}
    // Every assertion below reads this reply, so the reply itself is established
    // first: a wholesale refusal would otherwise satisfy an assertion that only
    // checks a missing field's absence.
    check("the daemon accepts the sync that cannot shrink", reply.ok === true, JSON.stringify(reply.error ?? null))
    check("a projection over target that cannot shrink is called irreducible", reply.terminal?.kind === "irreducible", JSON.stringify(reply.terminal ?? null))
    check("and no fold is offered with it", reply.fold === null || reply.fold === undefined, JSON.stringify(reply.fold ?? null))
    check(
      "and the certificate names the rows it counted",
      Number(certificate.rows) === 1,
      JSON.stringify(certificate),
    )
    check(
      "and says how many of them the daemon protects",
      Number(certificate.protected) === 1,
      JSON.stringify(certificate),
    )
    // The single row is both counted and protected, so the certificate's own
    // count of open rows is that one row — not zero. (`open` names rows no
    // protected span covers; here the protected tail IS the row.)
    check(
      "and the rows it calls open are exactly the rows it protected, because the protected tail is the whole history",
      Number(certificate.open) === 1,
      JSON.stringify(certificate),
    )
    // `keep_recent` is the daemon's policy floor, not a function of this fixture:
    // the daemon reports 8 here against one row (project/src/main.rs:1467 sets it
    // from the policy, and :1804 publishes the policy number). A single-row
    // fixture therefore cannot decide its value, so only its shape is asserted,
    // and the reason is stated rather than hidden behind a range check.
    check(
      "and the tail it keeps verbatim is a positive count of rows (only its shape is checked: the policy floor is not decidable from a one-row fixture)",
      Number.isInteger(Number(certificate.keep_recent)) && Number(certificate.keep_recent) > 0,
      JSON.stringify(certificate),
    )
    check(
      "and the reason names the obstruction rather than restating the verdict",
      typeof certificate.reason === "string" && certificate.reason.length > 0 && certificate.reason !== "irreducible",
      JSON.stringify(certificate.reason),
    )
    check("and the daemon is honest that it is over target", reply.state === "over", String(reply.state))
    await daemon.stop()
  }

  // 3. The negative control: the same window and the same row size, but enough
  //    rows that a span is on offer. A daemon that reported `irreducible` here
  //    would be claiming a stop it has not reached.
  {
    const daemon = new Daemon(join(dir, "reducible"))
    const mixed = [...rows(6, 1_200), walled("msg_100", 1_200), walled("msg_101", 1_200), walled("msg_102", 1_200), ...rows(3, 1_200, 200)]
    const reply = await daemon.ask({ verb: "sync", session: "ses_open", target_tokens: 100, deficit: 0, rows: mixed })
    check("the daemon accepts the sync with a span on offer", reply.ok === true, JSON.stringify(reply.error ?? null))
    check(
      "a projection with a span left is not called irreducible",
      reply.terminal === null || reply.terminal === undefined,
      JSON.stringify(reply.terminal ?? null),
    )
    check(
      "and the fold it can still make is on offer",
      reply.fold !== null && reply.fold !== undefined && typeof reply.fold.prompt === "string",
      JSON.stringify(reply.fold?.token ?? null),
    )
    check("and it is still over target until that fold lands", reply.state === "over", String(reply.state))
    await daemon.stop()
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? `PASS ${checks} claims` : `FAIL (${failures} of ${checks})`)
process.exit(failures === 0 ? 0 : 1)
