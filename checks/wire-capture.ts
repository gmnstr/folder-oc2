// The wire-capture boundary, checked against itself.
//
// Two questions, and this file answers only these two:
//
//   1. Is the capture record byte-exact? A body is written with awkward whitespace
//      and key order, sent through the proxy, and the record's byte field is made to
//      reproduce those exact bytes and no others. A capture that stored a
//      re-serialisation would pass every other test in this repository and fail here.
//   2. Does the probe harness run to completion without leaving the machine? Every
//      scenario goes through a real proxy to a loopback stub upstream; the run counts
//      the requests it sent, and every bench refuses a non-loopback capture URL, so a
//      non-zero count with zero external hosts is a measurement, not a claim.
//
// What this file deliberately does not do: derive a cache hit rate from the request,
// or assert anything about a live provider route. The record carries the usage the
// upstream reported; whether a specific route reports any is the report's question,
// not a check's.

import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import { createClock } from "../tools/wire-capture/clock.ts"
import { equal, restoreBytes, sha256Hex } from "../tools/wire-capture/bytes.ts"
import { captureFile, startCapture, type WireRecord } from "../tools/wire-capture/proxy.ts"
import { startStubUpstream } from "../tools/wire-capture/stub-upstream.ts"
import { runProbes } from "../tools/wire-capture/probes.ts"

const DIR = mkdtempSync(join(tmpdir(), "acp-wire-capture-"))
let failures = 0
function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A body a re-serialiser cannot reproduce: spacing, newlines, key order that is not
// alphabetical, and a duplicate-ish structure no formatter would emit. If the record
// ever stores `JSON.stringify(JSON.parse(body))`, this differs and the check fails.
const ODD_BODY =
  '{ "model" : "stub-prefix-cache-1",\n  "max_tokens":64,\n\t"system":"keep me byte-identical",\n  "messages": [ {"role":"user","content":"hi"} ] }'
const ODD_BYTES = new TextEncoder().encode(ODD_BODY)

async function byteExactness(): Promise<void> {
  const dir = join(DIR, "byte-exactness")
  const clock = createClock()
  const stub = startStubUpstream({ clock, capacity: 8 })
  const capture = startCapture({
    outDir: dir,
    clock,
    upstreamUrl: stub.url,
    route: { route: "anthropic-messages", tariff: "stub-prefix-cache", upstream: "stub" },
  })
  try {
    const answer = await fetch(`${capture.url}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        authorization: "Bearer not-a-real-key",
        "x-api-key": "also-not-a-real-key",
      },
      body: ODD_BYTES,
    })
    await answer.text()

    const record = capture.records[0]
    check("the proxy recorded the exchange", record !== undefined)
    if (record === undefined) return

    const restored = restoreBytes(record.request.b64)
    check("the byte field restores to the exact bytes sent", equal(restored, ODD_BYTES), `${restored.byteLength} vs ${ODD_BYTES.byteLength} bytes`)
    check("the recorded length is the length sent", record.request.bytes === ODD_BYTES.byteLength, `${record.request.bytes}`)
    check("the record's sha256 is the sha256 of the bytes sent", record.request.sha256 === sha256Hex(ODD_BYTES), record.request.sha256.slice(0, 12))
    check("the record's text is the exact text sent (round-trip is lossless here)", record.request.text === ODD_BODY)
    check(
      "the recorded text is not a re-serialisation",
      record.request.text === null || !record.request.text.startsWith('{"model":"stub-prefix-cache-1"'),
    )

    // The artifact on disk is the record, not a summary of it.
    const lines = readFileSync(captureFile(dir), "utf8").trim().split("\n")
    check("exactly one JSONL line was written", lines.length === 1, `${lines.length} lines`)
    const parsed = JSON.parse(lines[0]) as WireRecord
    check("the artifact line restores to the same bytes", equal(restoreBytes(parsed.request.b64), ODD_BYTES))
    check("the artifact line carries the same identity", parsed.request.sha256 === record.request.sha256)
    check("the artifact line carries the route label", parsed.route.route === "anthropic-messages" && parsed.route.tariff === "stub-prefix-cache")
    check("the artifact line carries the model it was sent with", parsed.model === "stub-prefix-cache-1")
    check("the artifact line carries provider-reported usage", parsed.response !== null && parsed.response.usage.dialect === "anthropic")

    // Credentials: names recorded, values never.
    const artifact = readFileSync(captureFile(dir), "utf8")
    check("the credential header is named in the record", record.headers.withheld.includes("authorization"))
    check("the api-key header is named in the record", record.headers.withheld.includes("x-api-key"))
    check("no credential value reached the artifact", !artifact.includes("not-a-real-key"))
    check("the auth header is not among the recorded headers", record.headers.recorded.authorization === undefined)
    check("the routing header is recorded", record.headers.recorded["anthropic-version"] === "2023-06-01")

    // Usage is the upstream's, and it is a first write rather than an invented read.
    const usage = record.response?.usage
    check("the first request reports a cache write", (usage?.cache_write ?? 0) > 0, `write=${String(usage?.cache_write)}`)
    check("the first request reports no cache read", usage?.cache_read === 0, `read=${String(usage?.cache_read)}`)
  } finally {
    await capture.close()
    await stub.close()
  }
}

async function credBreakdown(): Promise<void> {
  // A request with no cache markers at all: a route that reports no cache field must
  // record `null`, never `0`, because zero is a measurement and absent is not.
  const dir = join(DIR, "absent-usage")
  const clock = createClock()
  const stub = startStubUpstream({ clock, capacity: 8 })
  const capture = startCapture({
    outDir: dir,
    clock,
    upstreamUrl: stub.url,
    route: { route: "anthropic-messages", tariff: "stub-prefix-cache", upstream: "stub" },
  })
  try {
    // A body the stub cannot parse answers 400 with an error object and no usage.
    const answer = await fetch(`${capture.url}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer not-a-real-key" },
      body: new TextEncoder().encode("this is not json"),
    })
    await answer.text()
    const record = capture.records[0]
    check("an unparseable request is still recorded", record !== undefined)
    check("the failed request records the status the upstream returned", record?.response?.status === 400, `${String(record?.response?.status)}`)
    check("absent cache fields stay null rather than becoming zero", record?.response?.usage.cache_read === null && record?.response?.usage.cache_write === null)

    const artifact = readFileSync(captureFile(dir), "utf8")
    check("the unparseable body is still captured verbatim", artifact.includes(Buffer.from("this is not json").toString("base64")))
  } finally {
    await capture.close()
    await stub.close()
  }
}

/** The forwarding defect the live route exposed: a gateway answers with a gzip body
 * labelled `content-encoding: gzip`, `fetch` decodes it before the proxy counts the
 * bytes, and re-emitting the label tells the client to inflate plain JSON. The
 * regression is asserted from the client side, because that is where it failed. */
async function compressedUpstream(): Promise<void> {
  const dir = join(DIR, "content-encoding")
  const clock = createClock()
  const payload = JSON.stringify({
    id: "msg_stub",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text: "ok" }],
    usage: { input_tokens: 7, output_tokens: 3, cache_read_input_tokens: 0, cache_creation_input_tokens: 7 },
  })
  const compressed = gzipSync(Buffer.from(payload, "utf8"))
  const server = createServer((req, res) => {
    req.resume()
    req.on("end", () => {
      res.writeHead(200, {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "content-length": String(compressed.byteLength),
      })
      res.end(compressed)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("the compressed upstream is not listening")
  const capture = startCapture({
    outDir: dir,
    clock,
    upstreamUrl: `http://127.0.0.1:${address.port}`,
    route: { route: "anthropic-messages", tariff: "stub-prefix-cache", upstream: "stub-gzip" },
  })
  try {
    // Under the defect, Bun's fetch fails while decoding the mislabelled body, so the
    // request itself can throw; that is the failure the check must report, not crash on.
    let answer: Response | null = null
    let fetchError: string | null = null
    try {
      answer = await fetch(`${capture.url}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: ODD_BYTES,
      })
    } catch (cause) {
      fetchError = cause instanceof Error ? cause.message : String(cause)
    }
    check(
      "a compressed upstream answer is not labelled compressed for the client",
      answer !== null && answer.headers.get("content-encoding") === null,
      fetchError ?? `content-encoding=${String(answer?.headers.get("content-encoding"))}`,
    )
    let text = ""
    let decodeError: string | null = fetchError
    if (answer !== null) {
      try {
        text = await answer.text()
      } catch (cause) {
        decodeError = cause instanceof Error ? cause.message : String(cause)
      }
    }
    check("the client decodes the forwarded body without inflating it", decodeError === null && text === payload, decodeError ?? text.slice(0, 60))
    const record = capture.records[0]
    check(
      "the capture counts the decoded bytes the client receives",
      record?.response?.bytes === Buffer.byteLength(payload),
      `${String(record?.response?.bytes)} vs ${Buffer.byteLength(payload)}`,
    )
    check(
      "the usage survives a compressed upstream answer",
      record?.response?.usage.dialect === "anthropic" && record?.response?.usage.input === 7 && record?.response?.usage.cache_read === 0,
      `dialect=${String(record?.response?.usage.dialect)} input=${String(record?.response?.usage.input)}`,
    )
  } finally {
    await capture.close()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

async function harness(): Promise<void> {
  const root = join(DIR, "probes")
  const run = await runProbes({ root })
  try {
    check("the harness ran all five scenarios", run.scenarios.length === 5, `${run.scenarios.length}`)
    const names = run.scenarios.map((s) => s.name)
    for (const expected of ["append-only growth", "novel folds", "exact restoration", "controlled idle delays", "non-consecutive prefix reuse"]) {
      check(`scenario present: ${expected}`, names.includes(expected))
    }
    for (const scenario of run.scenarios) {
      const failed = scenario.checks.filter((c) => !c.ok)
      check(`every assertion holds: ${scenario.name}`, failed.length === 0, failed.map((c) => `${c.name} (${c.detail})`).join("; "))
      check(`the scenario has assertions: ${scenario.name}`, scenario.checks.length > 0, `${scenario.checks.length}`)
    }

    check("the harness sent requests", run.requests > 0, `${run.requests}`)
    check("the 5m TTL boundary was located", run.ttl["5m"]?.hit_after_ms === 60_000 && run.ttl["5m"]?.miss_after_ms === 301_000)
    check("the 1h marker outlived the 5m boundary", (run.ttl["1h"]?.hit_after_ms ?? 0) > 300_000)

    // Every scenario writes its own artifact, and the artifacts together must hold
    // exactly one record per request sent — no more (a duplicate write) and no fewer
    // (a request that left the process without a record).
    const lanes = ["append-only-growth", "novel-folds", "exact-restoration", "idle-delays", "idle-delays-1h", "non-consecutive-cap4", "non-consecutive-cap2"]
    let lines = 0
    for (const lane of lanes) {
      const text = readFileSync(captureFile(join(root, lane)), "utf8").trim()
      check(`the artifact exists and is non-empty: ${lane}`, text.length > 0)
      lines += text.split("\n").length
    }
    check("the artifacts hold one record per request sent", lines === run.requests, `${lines} records vs ${run.requests} requests`)

    // The measured effect the report has to describe, asserted rather than narrated:
    // a fold must lose read tokens relative to the append-only case.
    const folds = run.scenarios.find((s) => s.name === "novel folds")
    const lost = folds?.observed.read_lost
    check("a fold loses cached prefix", typeof lost === "number" && lost > 0, `lost=${String(lost)}`)

    const reuse = run.scenarios.find((s) => s.name === "non-consecutive prefix reuse")
    const ratio = reuse?.observed.retained_ratio
    check("a tight-capacity route retains less of a non-consecutive prefix", typeof ratio === "number" && ratio < 1, `ratio=${String(ratio)}`)
  } finally {
    await run.close()
  }
}

try {
  await byteExactness()
  await credBreakdown()
  await compressedUpstream()
  await harness()
} finally {
  rmSync(DIR, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
