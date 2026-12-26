// Safety: isolated real-OpenCode wire test only. It re-executes itself inside `unshare -rmn`, asserts there is no
// external route before starting OpenCode, maps api.commandcode.ai to a local TLS recorder via /etc/hosts, and
// refuses to run unless isolation is proven. Never contacts a real provider or prints credential values.
// Run: bun test/wire-isolated.ts --out /tmp/work/angle-live/wire-isolated-<unique> --opencode <binary>
// If `unshare -rmn` is unavailable, the test refuses to run fixed mode and exits nonzero.

import { createServer as createHttpsServer } from "node:https"
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { connect } from "node:net"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { randomBytes } from "node:crypto"
import { loadManifest } from "../src/manifest"
import { buildCleanEnv } from "../src/config"
import { ARMS } from "../src/types"

const scriptPath = fileURLToPath(import.meta.url)
const suiteDir = resolve(dirname(scriptPath), "../..")
const INSIDE_ENV = "ANGLE_WIRE_INSIDE_NETNS"

function argValue(name: string, fallback: string): string {
  const i = process.argv.indexOf(name)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback
}

const outDir = resolve(argValue("--out", `/tmp/work/angle-live/wire-isolated-${Date.now()}`))
const opencodeBin = argValue("--opencode", process.env.OPENCODE_BIN ?? "/app/dist/opencode-linux-x64/bin/opencode")

const cleanEnv = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string"))

if (!process.env[INSIDE_ENV]) {
  const res = Bun.spawnSync(["unshare", "-rmn", "--", process.argv[0] ?? "bun", scriptPath, ...process.argv.slice(2)], {
    env: { ...cleanEnv(), [INSIDE_ENV]: "1" },
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  })
  if (res.exitCode !== 0) {
    console.error(`WIRE TEST REFUSED: cannot prove network isolation (unshare -rmn exit=${res.exitCode})`)
    process.exit(res.exitCode === 0 ? 1 : res.exitCode)
  }
  process.exit(0)
}

function run(cmd: string, args: string[]): { ok: boolean; stdout: string; stderr: string; status: number } {
  const r = Bun.spawnSync([cmd, ...args], { stdout: "pipe", stderr: "pipe" })
  const stdout = new TextDecoder().decode(r.stdout)
  const stderr = new TextDecoder().decode(r.stderr)
  return { ok: r.exitCode === 0, stdout, stderr, status: r.exitCode }
}

function externalConnectWouldSucceed(): Promise<boolean> {
  return new Promise((resolveP) => {
    let settled = false
    const finish = (connected: boolean) => {
      if (settled) return
      settled = true
      try { sock.destroy() } catch {}
      resolveP(connected)
    }
    const sock = connect({ host: "1.1.1.1", port: 443 })
    sock.setTimeout(1200, () => finish(false))
    sock.on("connect", () => finish(true))
    sock.on("error", () => finish(false))
  })
}

function sseText(model: string, text: string): string {
  const base = { id: "chatcmpl-1", object: "chat.completion.chunk", created: 1, model }
  const c1 = { ...base, choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }] }
  const c2 = { ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } }
  return `data: ${JSON.stringify(c1)}\n\ndata: ${JSON.stringify(c2)}\n\ndata: [DONE]\n\n`
}

const SUMMARY_TEMPLATE = [
  "## Objective", "- wire test objective", "", "## Requirements", "- (none)", "", "## Decisions", "- (none)", "",
  "## Work State", "### Completed", "- (none)", "", "### Active", "- (none)", "", "### Blocked", "- (none)", "",
  "## Next Move", "1. (none)", "", "## Relevant Files", "(none)", "", "## Important Context", "- (none)",
].join("\n")

async function main(): Promise<void> {
  if (!existsSync(opencodeBin)) throw new Error(`opencode binary missing: ${opencodeBin}`)
  mkdirSync(outDir, { recursive: true })
  mkdirSync(join(outDir, "certs"), { recursive: true })

  // 1. In-namespace isolation proof BEFORE launching OpenCode or binding the local recorder.
  const up = run("ip", ["link", "set", "lo", "up"])
  if (!up.ok) throw new Error(`cannot bring loopback up: ${up.stderr}`)
  const links = run("ip", ["-o", "link", "show"])
  const linkNames = links.stdout.split(/\r?\n/).map((l) => /^\d+:\s+([^:@\s]+)/.exec(l)?.[1]).filter(Boolean) as string[]
  if (!links.ok || linkNames.length === 0 || linkNames.some((n) => n !== "lo")) {
    throw new Error(`isolation failed: unexpected network interfaces ${JSON.stringify(linkNames)} (${links.stderr})`)
  }
  const routes = run("ip", ["route", "show"])
  if (!routes.ok || routes.stdout.trim().length > 0) {
    throw new Error(`isolation failed: non-empty route table: ${routes.stdout || routes.stderr}`)
  }
  if (await externalConnectWouldSucceed()) throw new Error("isolation failed: external TCP connect to 1.1.1.1:443 succeeded")
  const isolationProof = {
    namespace: process.env[INSIDE_ENV] === "1",
    interfaces: linkNames,
    routes: routes.stdout.trim(),
    external_443_connect: false,
  }

  // 2. Local TLS recorder certificate + hosts binding for api.commandcode.ai.
  const certFile = join(outDir, "certs", "cert.pem")
  const keyFile = join(outDir, "certs", "key.pem")
  const cert = run("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyFile, "-out", certFile, "-days", "1", "-subj", "/CN=api.commandcode.ai", "-addext", "subjectAltName=DNS:api.commandcode.ai"])
  if (!cert.ok) throw new Error(`cert generation failed: ${cert.stderr}`)
  const hostsFile = join(outDir, "hosts-wire")
  writeFileSync(hostsFile, "127.0.0.1 localhost api.commandcode.ai\n::1 localhost\n")
  const mount = run("mount", ["--bind", hostsFile, "/etc/hosts"])
  if (!mount.ok) throw new Error(`hosts bind failed: ${mount.stderr}`)

  // 3. Valid no-op arm plugins so every arm runs through buildCleanEnv's arm config without deploying arm code.
  const stubs = join(outDir, "stubs")
  mkdirSync(join(stubs, "folder-plugin"), { recursive: true })
  mkdirSync(join(stubs, "bili-plugin"), { recursive: true })
  const noopPlugin = (id: string) => `import { Plugin } from "@opencode/plugin"\nexport default Plugin.define({ id: ${JSON.stringify(id)}, async setup() {} })\n`
  writeFileSync(join(stubs, "folder-plugin", "index.ts"), noopPlugin("wire-noop-folder"))
  writeFileSync(join(stubs, "bili-plugin", "index.ts"), noopPlugin("wire-noop-bili"))
  writeFileSync(join(stubs, "folder-daemon"), "wire test placeholder daemon (never executed)\n")
  chmodSync(join(stubs, "folder-daemon"), 0o755)

  // 4. One HTTPS recorder on loopback:443 for all arms; records every wire request.
  const wires: Array<{ seq: number; arm: string; method: string; url: string; host: string; body: any; bodyKeys: string[] }> = []
  let seq = 0
  let currentArm = "init"
  const server = createHttpsServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, (req, res) => {
    const chunks: Uint8Array[] = []
    req.on("data", (c: string | Uint8Array) => chunks.push(typeof c === "string" ? new TextEncoder().encode(c) : c))
    req.on("end", () => {
      const raw = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8")
      let body: any = {}
      try { body = JSON.parse(raw) } catch {}
      seq += 1
      const rawHost = req.headers.host
      const host = Array.isArray(rawHost) ? rawHost.join(",") : (rawHost ?? "")
      const rec = { seq, arm: currentArm, method: req.method ?? "", url: req.url ?? "", host, body, bodyKeys: Object.keys(body) }
      wires.push(rec)
      const armDir = join(outDir, `arm-${currentArm}`)
      mkdirSync(armDir, { recursive: true })
      writeFileSync(join(armDir, `wire-${seq}.json`), JSON.stringify(rec, null, 2))
      if (!(req.url ?? "").includes("/chat/completions")) {
        res.writeHead(404, { "content-type": "application/json" })
        res.end(JSON.stringify({ error: { message: "wire recorder only accepts /provider/v1/chat/completions" } }))
        return
      }
      const model = String(body.model ?? "unknown")
      const isSummary = body.messages?.some((m: any) => JSON.stringify(m).includes("You MUST summarize the conversation above"))
      const text = isSummary ? SUMMARY_TEMPLATE : "OK"
      if (body.stream === false) {
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({ id: "chatcmpl-wire", object: "chat.completion", created: 1, model, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } }))
      } else {
        res.writeHead(200, { "content-type": "text/event-stream" })
        res.end(sseText(model, text))
      }
    })
  })
  await new Promise<void>((resolveP, rejectP) => {
    let settled = false
    server.on("error", (err: unknown) => { if (!settled) { settled = true; rejectP(err) } })
    server.listen(443, "127.0.0.1", () => { settled = true; resolveP() })
  })

  const manifest = loadManifest({ suiteDir })
  if (manifest.errors.length > 0) throw new Error(`manifest errors: ${manifest.errors.join("; ")}`)
  const task = manifest.tasks.find((t) => t.id === "needle")!
  const route = manifest.model.route
  const providerId = manifest.model.provider
  const modelId = manifest.model.id
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const armReports: Array<Record<string, unknown>> = []

  try {
    for (const arm of ARMS) {
      currentArm = arm
      const armStart = wires.length
      const workRoot = join(outDir, "envwork")
      const runId = `wire-${arm}`
      const serverPassword = randomBytes(12).toString("hex")
      const plan = buildCleanEnv({
        arm,
        task,
        manifest,
        runId,
        workRoot,
        modelRoute: route,
        credential: { source: "env", dbPath: join(outDir, "no-db"), parentEnv: { CMD_API_KEY: "wire-sentinel-dummy-not-a-credential" } },
        opencodeBin,
        folderPlugin: join(stubs, "folder-plugin"),
        folderDaemon: join(stubs, "folder-daemon"),
        folderFrozenPlugin: join(stubs, "folder-plugin"),
        folderFrozenDaemon: join(stubs, "folder-daemon"),
        biliPlugin: join(stubs, "bili-plugin"),
        contextLimit: task.window_tokens,
        serverPassword,
      } as any)
      const env: Record<string, string> = { ...plan.env, ...plan.secretEnv, NO_COLOR: "1", NODE_EXTRA_CA_CERTS: certFile }
      const repoDir = join(plan.dirs.work, "repo")
      mkdirSync(repoDir, { recursive: true })
      const opencodePort = 26000 + Math.floor(Math.random() * 1000)
      const base = `http://127.0.0.1:${opencodePort}`
      const auth = `Basic ${Buffer.from(`opencode:${serverPassword}`).toString("base64")}`
      const logFile = join(outDir, `server-${arm}.log`)
      const proc = Bun.spawn([opencodeBin, "serve", "--hostname", "127.0.0.1", "--port", String(opencodePort)], {
        cwd: repoDir, env, stdout: "pipe", stderr: "pipe",
      })
      const log = async (stream: ReadableStream<Uint8Array> | undefined, tag: string) => {
        if (!stream) return
        const reader = stream.getReader()
        const dec = new TextDecoder()
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            const text = dec.decode(value, { stream: true })
            appendFileSync(logFile, `${tag}: ${text}\n`)
          }
        } catch {}
      }
      void log(proc.stdout as ReadableStream<Uint8Array>, "OC")
      void log(proc.stderr as ReadableStream<Uint8Array>, "OCERR")

      let sid: string | null = null
      const abort = new AbortController()
      try {
        const deadline = Date.now() + 30_000
        let ready = false
        while (Date.now() < deadline) {
          try {
            const r = await fetch(`${base}/api/session`, { headers: { authorization: auth } })
            if (r.ok) { ready = true; break }
          } catch {}
          if (proc.exitCode !== null) break
          await sleep(150)
        }
        if (!ready) {
          let logText = ""
          try { logText = readFileSync(logFile, "utf8").slice(-2000) } catch {}
          throw new Error(`arm ${arm}: opencode serve not ready or exited early; log tail: ${logText}`)
        }
        // Subscribe to SSE as the live adapter does; some hosts only run while watched.
        void (async () => {
          try {
            const ev = await fetch(`${base}/api/event`, { headers: { authorization: auth }, signal: abort.signal })
            if (ev.body) {
              const reader = ev.body.getReader()
              for (;;) { const { done } = await reader.read(); if (done) break }
            }
          } catch {}
        })()
        // Session create mirrors the live adapter: explicit model and variant medium.
        const cr = await fetch(`${base}/api/session`, {
          method: "POST",
          headers: { authorization: auth, "content-type": "application/json" },
          body: JSON.stringify({ title: `angle-live-wire-${arm}`, model: { providerID: providerId, id: modelId, variant: "medium" }, location: { directory: repoDir } }),
        })
        const created = await cr.text()
        sid = /"id":"(ses_[A-Za-z0-9]+)"/.exec(created)?.[1] ?? null
        if (!sid) throw new Error(`arm ${arm}: session create failed ${cr.status} ${created.slice(0, 400)}`)
        // Main turn request.
        const pr = await fetch(`${base}/api/session/${sid}/prompt`, {
          method: "POST",
          headers: { authorization: auth, "content-type": "application/json" },
          body: JSON.stringify({ text: "Reply with the single word OK." }),
        })
        if (!pr.ok) throw new Error(`arm ${arm}: prompt failed ${pr.status} ${await pr.text()}`)
        const isSummaryRec = (w: { body: any }) => JSON.stringify(w.body?.messages ?? []).includes("You MUST summarize the conversation above")
        const waitFor = async (pred: (slice: typeof wires) => boolean, label: string, timeoutMs = 25_000) => {
          const end = Date.now() + timeoutMs
          while (Date.now() < end) {
            if (pred(wires.slice(armStart))) return
            await sleep(150)
          }
          throw new Error(`arm ${arm}: timed out waiting for ${label}; captured=${wires.length - armStart}`)
        }
        await waitFor((slice) => slice.some((w) => !isSummaryRec(w)), "main request")
        // Summariser request via compaction (uses the session's own model/agent config).
        const cmp = await fetch(`${base}/api/session/${sid}/compact`, {
          method: "POST",
          headers: { authorization: auth, "content-type": "application/json" },
          body: JSON.stringify({}),
        })
        if (!cmp.ok) throw new Error(`arm ${arm}: compact failed ${cmp.status} ${await cmp.text()}`)
        await waitFor((slice) => slice.some(isSummaryRec), "summariser request")
        await sleep(500)
      } finally {
        abort.abort()
        try { proc.kill("SIGTERM") } catch {}
        try { await Promise.race([proc.exited, sleep(3000)]) } catch {}
        try { proc.kill("SIGKILL") } catch {}
      }

      const armWires = wires.slice(armStart)
      const mainCount = armWires.filter((w) => !JSON.stringify(w.body?.messages ?? []).includes("You MUST summarize the conversation above")).length
      const summaryCount = armWires.length - mainCount
      const failures: string[] = []
      if (mainCount < 1) failures.push(`main requests=${mainCount}`)
      if (summaryCount < 1) failures.push(`summariser requests=${summaryCount}`)
      for (const w of armWires) {
        if (w.method !== "POST") failures.push(`seq ${w.seq}: method ${w.method}`)
        if (w.host !== "api.commandcode.ai") failures.push(`seq ${w.seq}: host ${w.host}`)
        if (!w.url.includes("/provider/v1/chat/completions")) failures.push(`seq ${w.seq}: url ${w.url}`)
        if (w.body?.model !== modelId) failures.push(`seq ${w.seq}: model ${String(w.body?.model)} != ${modelId}`)
        if (w.body?.reasoning_effort !== "medium") failures.push(`seq ${w.seq}: reasoning_effort ${String(w.body?.reasoning_effort)} != medium`)
        if (w.body?.max_completion_tokens !== 8000) failures.push(`seq ${w.seq}: max_completion_tokens ${String(w.body?.max_completion_tokens)} != 8000`)
        if (w.body?.max_tokens !== undefined) failures.push(`seq ${w.seq}: unexpected max_tokens ${String(w.body.max_tokens)}`)
      }
      if (failures.length > 0) {
        throw new Error(`arm ${arm} wire assertions failed:\n${failures.join("\n")}\nrequests=${JSON.stringify(armWires, null, 2)}`)
      }
      const armReport = {
        arm,
        config_path: plan.configPath,
        request_count: armWires.length,
        main_count: mainCount,
        summary_count: summaryCount,
        requests: armWires.map((w) => ({ seq: w.seq, method: w.method, host: w.host, url: w.url, model: w.body?.model, reasoning_effort: w.body?.reasoning_effort, max_completion_tokens: w.body?.max_completion_tokens, stream: w.body?.stream })),
      }
      armReports.push(armReport)
      console.log(`PASS arm=${arm} requests=${armWires.length} main=${mainCount} summary=${summaryCount} model=${modelId} effort=medium output_limit=8000`)
    }
  } finally {
    server.close()
  }

  const report = {
    schema_version: "angle-suite.live.wire-isolated.v1",
    created_at: new Date().toISOString(),
    opencode_bin: opencodeBin,
    suite_dir: suiteDir,
    route,
    isolation_proof: isolationProof,
    arms: armReports,
    all_requests_ok: true,
  }
  writeFileSync(join(outDir, "wire-isolated-report.json"), JSON.stringify(report, null, 2))
  console.log(`ALL WIRE CHECKS PASSED: ${ARMS.length} arms, ${wires.length} requests, model=${modelId}, reasoning_effort=medium, max_completion_tokens=8000, isolated netns=yes, external_route=no; report=${join(outDir, "wire-isolated-report.json")}`)
  process.exit(0)
}

main().catch((err) => {
  console.error(`WIRE TEST FAILED: ${err instanceof Error ? err.stack ?? err.message : String(err)}`)
  process.exit(1)
})
