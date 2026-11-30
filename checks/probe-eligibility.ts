// Scratch probe: prints the daemon's replies for the eligibility fixtures.
//
// Run: bun checks/probe-eligibility.ts   (temporary; not committed)
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-eligibility-probe-"))
const LIMIT = 16_000
const ROWS = 30

const settings = policyFile(
  {
    max_context_pressure: 0.5,
    protected_recent_tokens: 12_000,
    selection: { keep_recent: 3, min_covered: 2, min_release: 0 },
    leaf_bound_divisor: 4,
  },
  "eligibility-probe",
)

const proc = Bun.spawn(daemonArgv(dir, [], settings), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
const waiting: Array<(reply: any) => void> = []
const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const next = waiting.shift()
      if (next) next(JSON.parse(line))
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(24)}`),
  )

const wire = rows(ROWS)

async function leg(name: string, extra: Record<string, unknown>) {
  const reply = await call({ version: 2, verb: "sync", session: `ses_${name}`, target_tokens: LIMIT, deficit: 0, rows: wire, ...extra })
  console.log(`--- ${name}`)
  console.log(JSON.stringify(reply))
}

const reply = await call({ version: 2, verb: "sync", session: "ses_plain", target_tokens: LIMIT, deficit: 0, rows: wire })
console.log(JSON.stringify(reply))
proc.kill()
