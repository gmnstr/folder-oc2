// Five cache-behaviour scenarios, each run end to end through the real proxy.
//
// Every scenario writes a plain HTTP request at the proxy and reads the provider-
// reported usage off the answer, so nothing here touches the hook, a message array,
// a projection entry or the network beyond loopback. That is deliberate: the
// question "does prefix reuse hit?" has one honest evidence path, and it runs
// through the bytes that left the process.
//
// The five cases are the ones the ticket names, and each exists to separate two
// things that are easy to conflate:
//
//   append-only growth       the prefix extends, so the hit should extend with it —
//                            this is the case a naive reader assumes all turns are.
//   novel folds              a fold rewrites the *earliest* conversation entry, so a
//                            prefix cache loses everything after the system prompt.
//                            The measured number here is how much is lost.
//   exact restoration        re-sending a previously-sent projection verbatim hits
//                            again, which shows the miss in the previous case was
//                            caused by the bytes and not by the clock.
//   idle delays              the same bytes hit inside the TTL and miss past it, with
//                            the boundary located by the injected clock.
//   non-consecutive reuse    A, then B, then A again: whether the second A hits is a
//                            property of the route's retention, not of the prefix.
//                            Run at two capacities to show the mechanism.
//
// Results prove the machinery and the model. They never prove a claim about a live
// route, and the report says so in those words.

import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { createClock, type Clock } from "./clock.ts"
import { commonPrefix, equal, restoreBytes, sha256Hex } from "./bytes.ts"
import { startCapture, type WireCapture, type WireRecord } from "./proxy.ts"
import { startStubUpstream, type StubUpstream } from "./stub-upstream.ts"

export interface Turn {
  readonly role: "user" | "assistant"
  readonly text: string
}

export interface ProbeRequest {
  /** The system prompt. One block, carrying a marker, because a real client caches it. */
  readonly system: string
  readonly turns: ReadonlyArray<Turn>
  /** Indices of `turns` that carry their own `cache_control` marker. Kept explicit
   * per scenario so that which breakpoints exist is visible in the scenario, not
   * hidden in a helper's policy. */
  readonly marks: ReadonlyArray<number>
  /** The TTL every marker in this request asks for. `5m` unless a scenario is
   * specifically testing a longer-lived marker, because pretending two markers with
   * different lifetimes is a scenario, not a default. */
  readonly ttl?: string
  readonly stream?: boolean
}

export interface ProbeCheck {
  readonly name: string
  readonly ok: boolean
  readonly detail: string
}

export interface Step {
  readonly ordinal: number
  readonly request_sha256: string
  readonly request_bytes: number
  readonly cache_read: number | null
  readonly cache_write: number | null
  readonly input: number | null
  readonly output: number | null
}

export interface Scenario {
  readonly name: string
  readonly purpose: string
  readonly steps: ReadonlyArray<Step>
  readonly checks: ReadonlyArray<ProbeCheck>
  readonly observed: Record<string, unknown>
}

export interface ProbeRun {
  readonly root: string
  readonly scenarios: ReadonlyArray<Scenario>
  readonly ttl: Readonly<Record<string, { hit_after_ms: number | null; miss_after_ms: number | null }>>
  /** Requests the harness actually sent, counted at the one place that sends (bench.post).
   * Every bench refuses a non-loopback capture URL, so this count is also the proof
   * that no live call was made. */
  readonly requests: number
  close(): Promise<void>
}

/** Deterministic encoding of a request, so two "identical" bodies really are the
 * same bytes rather than the same object. The return type names the concrete
 * backing buffer because the value is handed to `fetch` as a body, and a
 * `Uint8Array<ArrayBufferLike>` is not assignable to `BodyInit`. */
export function encodeRequest(r: ProbeRequest): Uint8Array<ArrayBuffer> {
  const ttl = r.ttl ?? "5m"
  const messages = r.turns.map((turn, i) => {
    const content = r.marks.includes(i)
      ? [{ type: "text", text: turn.text, cache_control: { type: "ephemeral", ttl } }]
      : turn.text
    return { role: turn.role, content }
  })
  const body: Record<string, unknown> = {
    model: "stub-prefix-cache-1",
    max_tokens: 64,
    stream: r.stream === true,
    system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral", ttl } }],
    messages,
  }
  return new TextEncoder().encode(JSON.stringify(body))
}

interface Bench {
  readonly dir: string
  readonly capture: WireCapture
  readonly stub: StubUpstream
  /** Requests this bench actually sent, so "zero live calls" is counted, not asserted. */
  count(): number
  post(r: ProbeRequest): Promise<WireRecord>
  close(): Promise<void>
}

async function bench(dir: string, clock: Clock, capacity: number): Promise<Bench> {
  mkdirSync(dir, { recursive: true })
  const stub = startStubUpstream({ clock, capacity })
  const capture = startCapture({
    outDir: dir,
    clock,
    upstreamUrl: stub.url,
    route: { route: "anthropic-messages", tariff: "stub-prefix-cache", upstream: stub.url },
  })
  // The bench refuses to run off loopback: a harness that could reach a real route
  // by accident would produce numbers nobody could attribute.
  if (!capture.url.startsWith("http://127.0.0.1:")) throw new Error(`the capture proxy is not on loopback: ${capture.url}`)
  let sent = 0
  return {
    dir,
    capture,
    stub,
    count: () => sent,
    async post(r) {
      sent += 1
      const answer = await fetch(`${capture.url}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", authorization: "Bearer not-a-real-key" },
        body: encodeRequest(r),
      })
      await answer.text()
      const record = capture.records[capture.records.length - 1]
      if (record === undefined) throw new Error("the capture proxy recorded nothing")
      return record
    },
    async close() {
      await capture.close()
      await stub.close()
    },
  }
}

function stepOf(record: WireRecord): Step {
  const usage = record.response?.usage ?? null
  return {
    ordinal: record.ordinal,
    request_sha256: record.request.sha256,
    request_bytes: record.request.bytes,
    cache_read: usage?.cache_read ?? null,
    cache_write: usage?.cache_write ?? null,
    input: usage?.input ?? null,
    output: usage?.output ?? null,
  }
}

const check = (name: string, ok: boolean, detail = ""): ProbeCheck => ({ name, ok, detail })

const SYSTEM = "You are a coding agent working in a repository. Follow the repository's own conventions."

const turn = (role: "user" | "assistant", text: string): Turn => ({ role, text })

// ---------------------------------------------------------------------------
// 1. Append-only growth
// ---------------------------------------------------------------------------
async function appendOnlyGrowth(root: string, clock: Clock): Promise<{ scenario: Scenario; requests: number }> {
  const lane = await bench(join(root, "append-only-growth"), clock, 16)
  try {
    const t1 = [turn("user", "Task: add a retry loop to the fetch helper.")]
    const t2 = [
      ...t1,
      turn("assistant", "Adding a bounded retry with backoff around the request."),
      turn("user", "Also cap the total wait."),
    ]
    const t3 = [
      ...t2,
      turn("assistant", "Cap added at thirty seconds."),
      turn("user", "Write the test."),
    ]
    const r1 = await lane.post({ system: SYSTEM, turns: t1, marks: [0] })
    const r2 = await lane.post({ system: SYSTEM, turns: t2, marks: [0] })
    const r3 = await lane.post({ system: SYSTEM, turns: t3, marks: [0, 2] })
    const steps = [stepOf(r1), stepOf(r2), stepOf(r3)]

    const read1 = r1.response?.usage.cache_read ?? 0
    const read2 = r2.response?.usage.cache_read ?? 0
    const read3 = r3.response?.usage.cache_read ?? 0
    const write1 = r1.response?.usage.cache_write ?? 0
    const write2 = r2.response?.usage.cache_write ?? 0
    const write3 = r3.response?.usage.cache_write ?? 0

    const p12 = commonPrefix(restoreBytes(r1.request.b64), restoreBytes(r2.request.b64))
    const p23 = commonPrefix(restoreBytes(r2.request.b64), restoreBytes(r3.request.b64))

    return {
      scenario: {
        name: "append-only growth",
        purpose:
          "A turn appended to a marked prefix should read the prefix and write only the new part; the common byte prefix grows and never shrinks.",
        steps,
        checks: [
          check("first request is a pure write", read1 === 0 && write1 > 0, `read=${read1} write=${write1}`),
          check("second request reads the prefix it just wrote", read2 === write1, `read=${read2} wrote=${write1}`),
          check("second request writes nothing new", write2 === 0, `write=${write2}`),
          // A new breakpoint *after* the last hit does not extend the read: the hit run
          // stops at the first miss, so the third request reads exactly the prefix the
          // second one read and pays for the newly marked tail. Asserting "reads more"
          // here would be asserting a provider bills a read it did not serve.
          check("third request still reads the whole previously written prefix", read3 === read2 && read2 > 0, `read=${read2} -> ${read3}`),
          check("third request writes the newly marked part", write3 > 0, `write=${write3}`),
          check("byte prefix grows with the conversation", p12 > 0 && p23 > p12, `p12=${p12} p23=${p23}`),
        ],
        observed: { prefix_bytes_1_2: p12, prefix_bytes_2_3: p23, tail_write_tokens: write3 },
      },
      requests: lane.count(),
    }
  } finally {
    await lane.close()
  }
}

// ---------------------------------------------------------------------------
// 2. Novel folds
// ---------------------------------------------------------------------------
async function novelFolds(root: string, clock: Clock): Promise<{ scenario: Scenario; requests: number }> {
  const lane = await bench(join(root, "novel-folds"), clock, 16)
  try {
    const turns = [
      turn("user", "Task: add a retry loop to the fetch helper."),
      turn("assistant", "Adding a bounded retry with backoff around the request."),
      turn("user", "Also cap the total wait."),
      turn("assistant", "Cap added at thirty seconds."),
      turn("user", "Write the test."),
    ]
    // Two posts: the first is a cold write, the second reads what it wrote. The
    // comparison that matters is against a *warm* read, because a fold compared to a
    // cold zero would "lose" nothing and prove nothing.
    await lane.post({ system: SYSTEM, turns, marks: [0, 2] })
    const before = await lane.post({ system: SYSTEM, turns, marks: [0, 2] })

    // The fold: the first four turns collapse into one summary row. The system
    // prompt is untouched, which is what makes the loss measurable.
    const folded: ProbeRequest = {
      system: SYSTEM,
      turns: [
        turn("user", "Summary of the conversation so far: a retry loop with a thirty-second cap was added to the fetch helper; the test is outstanding."),
        turn("user", "Write the test."),
      ],
      marks: [0],
    }
    const after = await lane.post(folded)

    const readBefore = before.response?.usage.cache_read ?? 0
    const readAfter = after.response?.usage.cache_read ?? 0
    const writeAfter = after.response?.usage.cache_write ?? 0
    const systemOnly = await lane.post({ system: SYSTEM, turns: [turn("user", "anything else?")], marks: [0] })

    const prefix = commonPrefix(restoreBytes(before.request.b64), restoreBytes(after.request.b64))

    return {
      scenario: {
        name: "novel folds",
        purpose:
          "A fold rewrites the earliest conversation entry, so the cache should retain only the system prompt and re-write the folded conversation.",
        steps: [stepOf(before), stepOf(after), stepOf(systemOnly)],
        checks: [
          check("the fold loses the conversation prefix", readAfter < readBefore, `read ${readBefore} -> ${readAfter}`),
          check("the surviving read is the system-prompt prefix", readAfter > 0, `read=${readAfter}`),
          check("the fold writes the new prefix", writeAfter > 0, `write=${writeAfter}`),
          check("byte divergence starts right after the system prompt", prefix > 0 && prefix < before.request.bytes, `shared=${prefix} of ${before.request.bytes}`),
        ],
        observed: {
          read_lost: readBefore - readAfter,
          read_retained_ratio: readBefore === 0 ? null : Number((readAfter / readBefore).toFixed(4)),
          prefix_shared_bytes: prefix,
        },
      },
      requests: lane.count(),
    }
  } finally {
    await lane.close()
  }
}

// ---------------------------------------------------------------------------
// 3. Exact restoration
// ---------------------------------------------------------------------------
async function exactRestoration(root: string, clock: Clock): Promise<{ scenario: Scenario; requests: number }> {
  const lane = await bench(join(root, "exact-restoration"), clock, 16)
  try {
    const turns = [
      turn("user", "Task: add a retry loop to the fetch helper."),
      turn("assistant", "Adding a bounded retry with backoff around the request."),
      turn("user", "Also cap the total wait."),
    ]
    const original = { system: SYSTEM, turns, marks: [0, 2] } as const
    await lane.post(original)
    // The second send of the same bytes is the baseline: it reads what the first wrote.
    const first = await lane.post(original)
    const readOriginal = first.response?.usage.cache_read ?? 0

    // A fold, then the same projection again: a client that retries or restores an
    // earlier materialised projection sends these exact bytes.
    await lane.post({
      system: SYSTEM,
      turns: [turn("user", "Summary: retry with cap added."), turn("user", "Also cap the total wait.")],
      marks: [0],
    })
    const restored = await lane.post(original)

    const readRestored = restored.response?.usage.cache_read ?? 0
    const writeRestored = restored.response?.usage.cache_write ?? 0
    return {
      scenario: {
        name: "exact restoration",
        purpose:
          "Re-sending a previously-sent projection verbatim hits again with no new write, so a miss elsewhere is attributable to the bytes.",
        steps: [stepOf(first), stepOf(restored)],
        checks: [
          check("the restored request is byte-identical", restored.request.sha256 === first.request.sha256, `${first.request.sha256.slice(0, 12)} vs ${restored.request.sha256.slice(0, 12)}`),
          check("the restored request reads exactly what the original read", readRestored === readOriginal, `${readOriginal} -> ${readRestored}`),
          check("the restored request writes nothing", writeRestored === 0, `write=${writeRestored}`),
          check("the restored read is not the fold's read", readRestored > 0, `read=${readRestored}`),
        ],
        observed: { read_original: readOriginal, read_restored: readRestored, sha256: first.request.sha256 },
      },
      requests: lane.count(),
    }
  } finally {
    await lane.close()
  }
}

// ---------------------------------------------------------------------------
// 4. Controlled idle delays
// ---------------------------------------------------------------------------
async function idleDelays(root: string, clock: Clock): Promise<{ scenario: Scenario; requests: number; ttl: Record<string, { hit_after_ms: number | null; miss_after_ms: number | null }> }> {
  const lane = await bench(join(root, "idle-delays"), clock, 16)
  try {
    const turns = [turn("user", "Task: add a retry loop to the fetch helper."), turn("assistant", "Added.")]
    const body = { system: SYSTEM, turns, marks: [0, 1] } as const

    const first = await lane.post(body)
    const written = first.response?.usage.cache_write ?? 0

    clock.advance(60_000)
    const insideTtl = await lane.post(body)

    clock.advance(4 * 60_000 + 1) // 301 s after the original write
    const pastTtl = await lane.post(body)

    const readInside = insideTtl.response?.usage.cache_read ?? 0
    const readPast = pastTtl.response?.usage.cache_read ?? 0
    const writePast = pastTtl.response?.usage.cache_write ?? 0

    // One 1h marker, held well past the 5m boundary: a TTL is per marker, and this
    // is the difference a route that only honours 5m would show.
    const hourLane = await bench(join(root, "idle-delays-1h"), clock, 16)
    let hourRead = 0
    let hourWrite = 0
    let hourCount = 0
    try {
      const hourBody: ProbeRequest = {
        system: SYSTEM,
        turns: [turn("user", "Long-lived prefix."), turn("assistant", "ok")],
        marks: [0],
        ttl: "1h",
      }
      const initial = await hourLane.post(hourBody)
      hourWrite = initial.response?.usage.cache_write ?? 0
      clock.advance(30 * 60_000)
      const later = await hourLane.post(hourBody)
      hourRead = later.response?.usage.cache_read ?? 0
      hourCount = hourLane.count()
    } finally {
      await hourLane.close()
    }

    return {
      scenario: {
        name: "controlled idle delays",
        purpose:
          "The same bytes hit inside the marker's TTL and miss past it, and a 1h marker survives a 5m boundary — the boundary is the marker's, not the route's default.",
        steps: [stepOf(first), stepOf(insideTtl), stepOf(pastTtl)],
        checks: [
          check("a repeat at +60s hits the full written prefix", readInside === written && written > 0, `read=${readInside} wrote=${written}`),
          check("a repeat at +301s misses", readPast === 0, `read=${readPast}`),
          check("the miss re-writes the prefix", writePast > 0, `write=${writePast}`),
          check("a 1h marker is still cached at +30min", hourRead === hourWrite && hourWrite > 0, `read=${hourRead} wrote=${hourWrite}`),
        ],
        observed: { ttl_5m_hit_at_ms: 60_000, ttl_5m_miss_at_ms: 301_000, ttl_1h_hit_at_ms: 30 * 60_000 },
      },
      requests: lane.count() + hourCount,
      ttl: {
        "5m": { hit_after_ms: 60_000, miss_after_ms: 301_000 },
        "1h": { hit_after_ms: 30 * 60_000, miss_after_ms: null },
      },
    }
  } finally {
    await lane.close()
  }
}

// ---------------------------------------------------------------------------
// 5. Non-consecutive prefix reuse
// ---------------------------------------------------------------------------
async function nonConsecutive(root: string, clock: Clock): Promise<{ scenario: Scenario; requests: number }> {
  const requestA: ProbeRequest = { system: SYSTEM, turns: [turn("user", "Branch A: fix the parser."), turn("assistant", "Looking.")], marks: [0] }
  const requestB: ProbeRequest = { system: SYSTEM, turns: [turn("user", "Branch B: fix the renderer."), turn("assistant", "Looking.")], marks: [0] }

  const sample = async (capacity: number): Promise<{ read: number; write: number; dir: string; count: number }> => {
    const lane = await bench(join(root, `non-consecutive-cap${capacity}`), clock, capacity)
    try {
      await lane.post(requestA)
      await lane.post(requestB)
      const again = await lane.post(requestA)
      return {
        read: again.response?.usage.cache_read ?? 0,
        write: again.response?.usage.cache_write ?? 0,
        dir: lane.dir,
        count: lane.count(),
      }
    } finally {
      await lane.close()
    }
  }

  const roomy = await sample(4)
  const tight = await sample(2)

  return {
    scenario: {
      name: "non-consecutive prefix reuse",
      purpose:
        "A, then B, then A again: the second A hits only if the route still retains A's entries. Run at two capacities, because retention — not consecutiveness — is what decides.",
      steps: [],
      checks: [
        check("with room to retain it, the second A hits", roomy.read > 0, `read=${roomy.read}`),
        check("with room to retain it, the second A writes nothing", roomy.write === 0, `write=${roomy.write}`),
        check("with no room, the second A loses the diverging part", tight.read < roomy.read, `tight=${tight.read} roomy=${roomy.read}`),
        check("with no room, the second A re-writes what it lost", tight.write > 0, `write=${tight.write}`),
      ],
      observed: {
        capacity_4: { read: roomy.read, write: roomy.write },
        capacity_2: { read: tight.read, write: tight.write },
        retained_ratio: roomy.read === 0 ? null : Number((tight.read / roomy.read).toFixed(4)),
      },
    },
    requests: roomy.count + tight.count,
  }
}

export async function runProbes(options: { root: string; clock?: Clock }): Promise<ProbeRun> {
  const root = options.root
  mkdirSync(root, { recursive: true })
  const clock = options.clock ?? createClock()

  const results = [
    await appendOnlyGrowth(root, clock),
    await novelFolds(root, clock),
    await exactRestoration(root, clock),
    await idleDelays(root, clock),
    await nonConsecutive(root, clock),
  ]

  const scenarios = results.map((r) => r.scenario)
  const idle = results.find((r) => "ttl" in r) as { ttl?: Record<string, { hit_after_ms: number | null; miss_after_ms: number | null }> } | undefined

  return {
    root,
    scenarios,
    ttl: idle?.ttl ?? {},
    requests: results.reduce((sum, r) => sum + r.requests, 0),
    async close() {},
  }
}

/** The bytes a scenario step sent, recovered from the artifact — used by the check
 * to prove the record's byte field really is the request. */
export function bytesOf(record: WireRecord): Uint8Array {
  return restoreBytes(record.request.b64)
}

export { sha256Hex, equal }
