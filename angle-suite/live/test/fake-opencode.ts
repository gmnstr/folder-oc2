// Safety: local loopback stub for fake-mode regression tests only. It never contacts a provider
// or external network and emits a scripted session.execution.failed event.
// Usage: bun test/fake-opencode.ts serve --hostname 127.0.0.1 --port <port>

import { createServer } from "node:http"

const args = process.argv.slice(2)
let port = 0
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port" && args[i + 1]) port = Number(args[i + 1])
}
if (!port) {
  console.error("fake-opencode: --port is required")
  process.exit(2)
}

const sessionId = "ses_fake_failure"
const failureEvent = {
  type: "session.execution.failed",
  data: {
    sessionID: sessionId,
    error: {
      type: "daemon",
      message: "the daemon has no move of any class left: every row outside the protected minimum is condensed or cannot be merged, split or rolled up",
    },
  },
}

let sseRes: { write(chunk: string): boolean; end(): void } | null = null

function sendJson(res: { statusCode: number; setHeader(name: string, value: string): void; end(chunk?: string): void }, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader("content-type", "application/json")
  res.end(JSON.stringify(body))
}

const server = createServer((req, res) => {
  const method = req.method ?? "GET"
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
  const path = url.pathname

  if (method === "GET" && path === "/api/session") {
    sendJson(res, 200, { data: [] })
    return
  }
  if (method === "POST" && path === "/api/session") {
    sendJson(res, 200, { id: sessionId })
    return
  }
  if (method === "GET" && path === "/api/event") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    })
    res.write(": connected\n\n")
    sseRes = res
    return
  }
  if (method === "POST" && /^\/api\/session\/[^/]+\/prompt$/.test(path)) {
    setTimeout(() => {
      try {
        if (sseRes) sseRes.write(`data: ${JSON.stringify(failureEvent)}\n\n`)
      } catch {
        // client disconnected
      }
    }, 25)
    sendJson(res, 200, { id: "msg_fake_failure" })
    return
  }
  if (method === "POST" && /^\/api\/session\/[^/]+\/interrupt$/.test(path)) {
    sendJson(res, 200, { interrupted: true })
    return
  }
  if (method === "POST" && /^\/api\/session\/[^/]+\/permission\/[^/]+\/reply$/.test(path)) {
    sendJson(res, 200, { ok: true })
    return
  }
  if (method === "GET" && /^\/api\/session\/[^/]+\/message$/.test(path)) {
    sendJson(res, 200, { data: [] })
    return
  }
  sendJson(res, 404, { error: "not found" })
})

function shutdown(): void {
  try { if (sseRes) sseRes.end() } catch {}
  try { server.close() } catch {}
  process.exit(0)
}
process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)

server.listen(port, "127.0.0.1", () => {
  // listening
})
