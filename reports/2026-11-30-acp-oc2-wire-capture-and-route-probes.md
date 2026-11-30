# ACP-OC2 — wire-level capture boundary and route cache probes

Ticket `prl-b044a2`. Parent spec:
`/mnt/vault/system/Meta/reports/2026-11-30-acp-oc2-ledger-context-projections/spec.md`
(user stories 24 and 26; the implementation decision at line 73). This report gates T10.

Status of this document: **the boundary, the record format and the probe harness are
implemented and green. No live-route measurement was obtained, so the prefix-reuse
verdict below is "not yet decidable", with the missing measurement and its exact command
named.** Nothing here authorises provider spend.

## 1. Why the boundary is not inside the hook

`grep -n "fetch(\|http://\|https://" plugin/index.ts` returns nothing: the plugin never
makes a provider HTTP call. It writes NDJSON to the `acp-oc2d` daemon and the OpenCode
host issues the provider request. A capture wrapped around a plugin-side call would
therefore capture nothing at all.

Even where a hook does see the body, it sees a different body. The README records the
frozen-k3732412 evidence turn: the hook carried 8592 chars of `system` against 8497 on the
wire, and 13117 chars of `tools` against 13813. The discrepancies run in both directions,
so neither figure bounds the other and a hook-level array can be neither substituted for
the wire bytes nor used to correct them.

The boundary is consequently a **local forwarding HTTP proxy** that the provider client is
pointed at (spec line 73, "such as a local proxy or observability gateway"). The bytes it
records are the bytes it read off the socket and forwarded, before and independent of any
host lowering.

## 2. The boundary, and the one function that writes a record

`tools/wire-capture/proxy.ts`

- `startCapture(options: CaptureOptions): WireCapture` — a `node:http` server on loopback.
  It reads the request body as `raw = new Uint8Array(Buffer.concat(chunks))`, forwards it
  with `fetch(new URL(path, target), { method, headers, body: raw, redirect: "manual" })`,
  buffers the answer, and writes it back.
- `appendRecord(file: string, record: WireRecord): void` — **the single writer**
  (`appendFileSync(file, JSON.stringify(record) + "\n")`). It is handed the record whose
  `request` is `describeBytes(raw)`: the raw socket bytes. It never sees a
  `ProjectionEntry`, a message array, or a re-serialised body. That is the criterion for
  step 1 of the ticket, and it holds by construction: `raw` is the only request value in
  scope at the call site.

Supporting modules, each with one job:

| Path | Role |
|---|---|
| `tools/wire-capture/bytes.ts` | byte-exact capture: base64 is authoritative, `sha256` its identity, `text` present only when decode→re-encode reproduces the exact bytes; also `commonPrefix` (the match a provider prefix cache performs) |
| `tools/wire-capture/usage.ts` | provider-reported usage only, across `anthropic` / `openai-chat` / `openai-responses`; an absent cache field stays `null`, never `0`; also `readPlacement` (where the `cache_control` markers are and which TTLs they name) |
| `tools/wire-capture/clock.ts` | injectable clock so TTL scenarios advance 301 s without waiting 301 s |
| `tools/wire-capture/stub-upstream.ts` | a prefix-cache model that reports cache usage, so the machine can be measured with zero provider spend |
| `tools/wire-capture/probes.ts` | the five named scenarios over that stub, through the real proxy |
| `tools/wire-capture/live-probe.ts` | the operator-run live segment (§ 6) |
| `checks/wire-capture.ts` | the check: byte exactness, credential hygiene, and all five scenarios |

## 3. Record format

One JSON object per line, appended to `<outDir>/capture.jsonl` (this example is the
shape the check asserts, including an `authorization` header the client sent; the stub run
in § 5 sent none, so its real `withheld` array is empty):

```json
{"ordinal":1,"at":"2026-11-30T16:50:32.970Z","method":"POST","path":"/v1/messages",
 "route":{"route":"anthropic-messages","tariff":"<operator label>","upstream":"api.anthropic.com"},
 "model":"<model id as sent>","dialect":"anthropic",
 "placement":{"markers":1,"ttls":["5m"],"marked_chars":101},
 "headers":{"recorded":{...},"withheld":["authorization"]},
 "request":{"b64":"...","text":"...|null","sha256":"...","bytes":355},
 "response":{"status":200,"sha256":"...","bytes":1234,"streamed":false,
             "usage":{"input":18,"output":8,"cache_read":0,"cache_write":26,
                      "cache_write_5m":26,"cache_write_1h":0,"total":52,"dialect":"anthropic"}},
 "error":null}
```

Contract points, in the order they matter:

1. **`request.b64` is the record of what was sent.** `request.sha256` is its identity and
   is computed over the raw bytes. `request.text` is a convenience: it is `null` unless the
   bytes decode to UTF-8 *and* re-encode identically, so a non-null `text` is guaranteed to
   be the same bytes. Re-serialising a parsed body would silently change key order,
   whitespace and number formatting — precisely the bytes a cache keys on.
2. **`route`** carries the routing and tariff identifiers needed to interpret the record.
   `tariff` is an operator label, recorded verbatim and never interpreted: the repository
   models no prices and no TTLs anywhere (`project/settings-v3.json` has no such keys), so
   a capture that derived one would be inventing it.
3. **`response.usage` is provider-reported and never derived.**
   `usage.ts` reads the vendor's own numbers; nothing in this boundary computes a hit rate
   from a byte prefix. A capture that computed its own would be the very confusion user
   story 26 exists to prevent.
4. **Credentials never enter the artifact.** `CREDENTIAL_NAME =
   /(authorization|api[-_]?key|token|secret|cookie|session|signature|bearer|credential)/i`
   sends the header's *name* into `headers.withheld`; the value is forwarded upstream and
   never written, never printed.
5. **A failed upstream round-trip is recorded, not dropped:** `response` is `null`, `error`
   holds the message, and the request bytes are still there.

`checks/wire-capture.ts` asserts each of these. The byte-exactness case posts a body with
deliberately awkward whitespace, tab indentation and non-alphabetical keys, then asserts
`restoreBytes(record.request.b64)` equals the exact bytes sent, that `sha256` matches, that
`text` is that same string, that the artifact holds exactly one JSONL line, and that
re-parsing the artifact reproduces the record.

## 4. Provider usage as captured (stub)

`stub-upstream.ts` reports usage in the Anthropic shape:
`{ input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens,
cache_creation: { ephemeral_5m_input_tokens, ephemeral_1h_input_tokens } }`, with
`input = max(0, total − read − write)`. `usage.ts` reads all three dialects
(`anthropic`, `openai-chat`, `openai-responses`) and a streamed answer is parsed from SSE,
merging events with null-coalescing so `message_delta` never erases `message_start`'s cache
read.

## 5. The five scenarios, with results

All five run through the real capture proxy over loopback, against the stub upstream, with
an injected clock. Every request is counted at the one place that sends it (`bench.post`),
and `bench()` throws unless the capture URL is on loopback — so "zero live calls" is
enforced, not asserted after the fact.

Run: `bun checks/wire-capture.ts` (temp dir per run). The measured numbers below come from
dumping the same harness at `/tmp/work/wc-probe-dump` (22 requests).

### 5.1 Append-only growth

Marks `[0]`, `[0]`, `[0,2]` over a growing conversation.

| step | cache read | cache write | input | request bytes |
|---|---|---|---|---|
| 1 | 0 | 35 | 0 | 393 |
| 2 | 35 | 0 | 24 | 535 |
| 3 | 35 | 24 | 15 | 714 |

Byte prefixes: 391 (`1→2`), 506 (`2→3`). Asserted: first is a pure write; the second reads
exactly what the first wrote and writes nothing; the third still reads the whole previously
written prefix and writes only the newly marked tail. The third's check is deliberately
`read3 === read2`, not `read3 > read2`: a breakpoint placed after the last hit does not
extend the read, and asserting otherwise would assert that a provider bills a read it did
not serve.

### 5.2 Novel folds

A 5-turn body posted twice (so the baseline is a *warm* read, not a cold zero), then the
folded 2-turn body with the summarised first turn, then a system-only body.

| state | cache read | cache write | input | bytes |
|---|---|---|---|---|
| warm baseline | 59 | 0 | — | 714 |
| after fold | 23 | 34 | 5 | 523 |
| system only | 23 | 5 | — | — |

`read_lost: 36`, `read_retained_ratio: 0.3898`, `prefix_shared_bytes: 296`. The byte
divergence starts strictly after the system prompt and strictly before the end of the
request — asserted with `commonPrefix`, because "the fold moved the boundary" is the claim
and "the request changed" would be trivially true.

### 5.3 Exact restoration

`original` (marks `[0,2]`), then a different fold, then `original` again.

- sha256 `a0e45a28d479014af624f4a0d63e7e9e80d0103b6e8f906f46e5fbbe59755203` before and after
- read 59 → 59, write 0, 608 bytes

Asserted: byte-identical, the same read as the original, zero write, and that the restored
read is *not* the fold's read (otherwise a route that ignored the body entirely would pass).

### 5.4 Controlled idle delays

Two lanes over the injected clock.

| lane | advance | result |
|---|---|---|
| 5m marker | +60 s | read = 39 = written, write 0 |
| 5m marker | +301 s total | read 0, write 39 (re-written) |
| 1h marker | +30 min | read 29 |

Emitted TTL block:

```json
{"5m":{"hit_after_ms":60000,"miss_after_ms":301000},
 "1h":{"hit_after_ms":1800000,"miss_after_ms":null}}
```

**Labelled stub.** These are the stub's own `DEFAULT_TTL_MS`
(`{"5m":5*60_000,"1h":60*60_000}` plus `auto:5*60_000` for a body with no markers at all),
not an observation from any provider. The 1h lane's `miss_after_ms` is `null` because the
scenario advances only 30 min and never reaches that boundary; it is not evidence that a
1h cache survives an hour.

### 5.5 Non-consecutive prefix reuse

A, B, A again, at two cache capacities.

| capacity | second A read | second A write | note |
|---|---|---|---|
| 4 | 31 | 0 | retained |
| 2 | 23 | 8 | diverging part evicted, re-written |

`retained_ratio: 0.7419`. Store inspection at capacity 1 confirmed real eviction: after A
the store held one entry; after B the A entry was gone and the returning A re-wrote 31
tokens.

**Labelled stub.** The capacity is the stub's LRU bound, not any provider's real cache.

### Operator path, exercised end to end against the stub

`live-probe.ts` was run against a loopback stub with a dummy key to prove the operator path
works before handing it over. Four steps, `gap_ms: 0`, artifact
`/tmp/work/wc-live-stub2/capture.jsonl`:

| step | sha256 (first 8) | bytes | cache read | cache write |
|---|---|---|---|---|
| A first | `35bb8a65` | 355 | 0 | 26 |
| A repeat | `35bb8a65` | 355 | 26 | 0 |
| B (diverges mid-conversation) | `2f74659c` | 351 | 26 | 0 |
| A again, non-consecutively | `35bb8a65` | 355 | 26 | 0 |

`grep -c "sk-not-a-real-key"` over both `capture.jsonl` and `summary.json` returns 0.

## 6. Live-route measurement: not obtained, operator-run

No credential for a cache-reporting route is present in the environment. `env`, filtered to
provider-ish names, yields only `EXA_API_KEY`, `GITHUB_MCP_TOKEN`, `MCP_AUTH_TOKEN`,
`NEURALWATT_API_KEY`, `OPENCODE_API_KEY`, `OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX`,
`OPENCODE_GO_API_KEY`, `OPENROUTER_API_KEY`. Reading `.env*` or a credential store to find
one is out of bounds for this ticket, and configuring a new provider account is also out of
bounds, so **the live segment is left to the operator** with the command below.

```sh
WIRE_CAPTURE_UPSTREAM=https://api.anthropic.com \
WIRE_CAPTURE_ROUTE=anthropic-messages \
WIRE_CAPTURE_TARIFF='<the tariff label you are testing>' \
WIRE_CAPTURE_AUTH_ENV=ANTHROPIC_API_KEY \
WIRE_CAPTURE_MODEL=claude-haiku-5-5 \
  bun tools/wire-capture/live-probe.ts --out /tmp/work/wire-live \
    --auth-header x-api-key --gap-ms 60000 --idle-ms 300000
```

For an OpenAI-shaped route use `WIRE_CAPTURE_UPSTREAM=https://api.openai.com`,
`WIRE_CAPTURE_ROUTE=openai-chat`, `--auth-header authorization --auth-prefix 'Bearer '`.

It sends four requests (A, A, B, A) plus one more after `--idle-ms`, and writes
`summary.json` beside `capture.jsonl` with per-step sha256, bytes, status, dialect,
placement and the provider's own usage. Four requests is the minimum that can answer the
question: A-repeat measures the consecutive hit, B measures the divergence, and the final A
measures whether the route served a non-consecutive prefix after an intervening request.

**Host-side aggregates are not a substitute and are not used below.** `/var/opencode-db/opencode.db`
(`session_v2`, rows with `tokens_input > 0`) reports, for example,
`deepseek/deepseek-flash` 1189 sessions with input 568,253,770, cache_read 27,553,305,778,
cache_write 3,672; `anthropic/claude-haiku-5-5 variant=low` 385 sessions with input
3,824,882, cache_read 202,605,059, cache_write 47,455,454; `zai/glm-5.3-flash variant=low`
638 sessions with cache_write 0. These are host bookkeeping over sessions with unknown
bodies, unknown marker placement and unknown idle gaps. They describe that caching happens
somewhere; they cannot say whether a *non-consecutive* prefix was served from cache, which
is the question line 87 gates the registry on.

## 7. Verdict

**Non-consecutive prefix reuse is not yet decidable from the evidence this ticket holds.**
The harness shows the machinery answers the question correctly when a route's behaviour is
known (stub: retained at capacity 4, partially lost at capacity 2), and that the operator
path records the answer faithfully when pointed at a live route. It holds no live route's
answer: no wire capture of a real provider was obtained, and host-side session aggregates
cannot substitute for one because they record no request bytes and no inter-request gaps.

Therefore the spec's line-87 gate — "build the prefix-registry machinery only if target
routes demonstrate usable non-consecutive cache hits within realistic idle intervals" — is
**not discharged by this ticket, and the registry should not be built on this evidence.**
That is the honest state, not a negative finding: the missing measurement is one operator
run of § 6 against each target route, at `--idle-ms` set to that route's realistic gap
(the 5m lane's boundary is where a coding tool's think-time actually sits), with
`summary.json` retained as the evidence. If the final `A again` step reports
`cache_read > 0` with `cache_write` at or near 0, the registry has its justification; if it
reports `cache_read: 0` and a re-write, it does not.

Two further caveats the decision must carry once measured:

- `usage.ts` reports `cache_write_5m` and `cache_write_1h` separately because Anthropic
  bills them differently; a verdict that ignores the split will misprice the result. The
  spec's cost model at line 83 is `|P| p_w − M(P, cache)(p_w − p_c)` and its break-even
  floor at line 84, `L* = ((S + T_tail) / (R − S)) · ((p_w − p_c) / p_c)`, both need a
  per-TTL write price, which only a live record supplies.
- Spec line 102 forbids live model or production-route claims until offline baselines,
  fail-closed checks and negative-controlled fidelity graders pass. A live capture obtained
  under § 6 is a measurement of route behaviour, not a licence to claim model quality.

## 8. Verification

| Command | Result |
|---|---|
| `bun checks/wire-capture.ts` | PASS — 52 assertions, 22 records vs 22 requests |
| `bun checks/pin.ts` | PASS |
| `lane-run.sh t2 'bun checks/typecheck.ts'` | PASS — tsc 7.0.2, 115 files, 0 diagnostics, strict |
| `bun checks/transport.ts` | PASS |
| `bun checks/hook.ts` | PASS |

`checks/typecheck.ts` must run in the lane (CT104 has `/usr/bin/tsc`); the vault host has
none, and the check correctly fails there rather than silently skipping.

Captured artifacts are written under a temp directory per check run and removed on exit; no
artifact is committed and no credential appears in one.
