# ACP-OC2 — live-route wire cache probe

Ticket `prl-810ff5`. Parent campaign `prl-c07250`. Parent spec:
`/mnt/vault/system/Meta/reports/2026-11-30-acp-oc2-ledger-context-projections/spec.md`
(line 87 gates the historical prefix registry `P = K ⊕ Δ` on empirical wire cache probes;
line 102 requires wire-level captures and provider-reported cache usage for every live
claim).

Status of this document: **live-route measurement obtained.** Two provider runs were
launched by the parent and three pinned-origin replicates were run by this ticket; every
step below is a captured wire record with provider-reported usage. All values are measured
on one route on one day. Nothing here authorises production rollout or cache economics.

This report is the follow-up to `reports/2026-11-30-acp-oc2-wire-capture-and-route-probes.md`
(historical record, unchanged). That document's live verdict was "not yet decidable"; this
one replaces it for the route named below.

**Headline, in measured terms.** A 3 040-token materialised ledger head carried on every
turn returned provider-reported `cache_read` 3 040 on 11 of 11 successful trials at 20 s
spacing and 3 of 3 at 301 s idle, when the serving origin was pinned to DeepInfra; unpinned,
the same head missed on 2 of 4 turns, one of them 718 ms after a hit. Non-consecutive reuse
(A → B → A) hit. The longest idle interval with a measured hit is 301 013 ms; no miss was
observed at any interval tested, so TTL ≥ 301 s with no upper bound measured (§10).


## 1. Route identity

| field | value |
| --- | --- |
| provider | OpenRouter — `https://openrouter.ai/api/v1` |
| model id | `deepseek/deepseek-chat-v3.1` |
| serving upstream | `DeepInfra` (pinned; see §5) |
| dialect | `openai-chat` (`/api/v1/chat/completions`) |
| tariff label | `openrouter list price 2026-11-30` |
| route label | `openrouter-deepseek-chat-v3.1` |
| date | 2026-11-30 22:45 – 2026-12-01 00:17 local |

The wire boundary is `tools/wire-capture/proxy.ts` (loopback forwarding proxy); the driver
is `tools/wire-capture/live-probe.ts`, which sends the client request through the proxy and
records the client-visible response. Cache figures are provider-reported:
`usage.prompt_tokens_details.cached_tokens` → `cache_read`, `cache_write` is not reported by
this dialect (always `null`, never `0`).

## 2. Artifacts

| run | directory | what it measures |
| --- | --- | --- |
| prefix | `/tmp/work/wire-live/openrouter-prefix` | exact-byte prefix reuse, consecutive and non-consecutive, plus 300 s idle |
| ledger | `/tmp/work/wire-live/openrouter-ledger` | constant materialised ledger head (`--head-records 80`), varying tail |
| repeat ×3 | `/tmp/work/wire-live/openrouter-repeat-{1,2,3}` | same head, five distinct tails at 20 s, then one at 301 s, origin pinned to DeepInfra |
| pin-test | `/tmp/work/wire-live/pin-test` | one pinned request, confirming the pin is accepted and labelled |
| smoke | `/tmp/work/wire-live/smoke` | negative control: 39-token request, no head — nothing to cache |

Each directory holds `capture.jsonl` (one `WireRecord` per request, request bytes and
response status/usage) and `summary.json` (per-step label, request sha256/bytes, status,
usage, and for the repeat runs the serving `provider` and the measured `waited_ms`).

`/tmp/work` is scratch, so the per-step summaries — the table facts every claim above rests
on — are committed beside this report as
`reports/2026-11-30-acp-oc2-t2-live-route-probe/{prefix,ledger,repeat-1,repeat-2,repeat-3,pin-test}.summary.json`
together with the prefix run's `prefix/capture.jsonl`. The larger `capture.jsonl` files for
the ledger and repeat runs stayed in `/tmp/work`; those summaries carry the same per-step
request sha256, status, usage, `provider` and `waited_ms` figures, and the captures add only
the request bytes.

## 3. Prefix run (exact-byte reuse, unpinned)

`--shape prefix --head-records 80 --gap-ms 60000 --idle-ms 300000`. Every step status 200.

| # | at | Δ from previous (ms) | request sha256 | bytes | input | cache_read | cache_write | step |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 22:45:27 | — | `563ec04a` | 11986 | 3092 | 0 | null | A first |
| 2 | 22:46:27 | 60548 | `563ec04a` | 11986 | 3092 | **3040** | null | A repeat |
| 3 | 22:47:28 | 60510 | `bd4c9a28` | 11982 | 3090 | 0 | null | B (diverges mid-conversation) |
| 4 | 22:48:28 | 60578 | `563ec04a` | 11986 | 3092 | **3040** | null | A again, non-consecutively |
| 5 | 22:53:29 | 300675 | `563ec04a` | 11986 | 3092 | **3040** | null | A after 300000 ms idle |

Bytes prove the identity: A is byte-identical at steps 1, 2, 4 and 5 (same sha256, same
11986 bytes); B shares its first 11898 chars with A and diverges at the branch label, so it
is a different prefix of a different conversation.

So on this route, an exact-byte prefix is served from cache
(1) immediately on a repeat, (2) after an intervening *different* request (A → B → A, i.e.
non-consecutively), and (3) after 300 s of idle. Steps 1 and 3 (cold prefixes) read 0, which
is the expected control: a genuinely new prefix has nothing to read.

## 4. Ledger run (constant materialised head, varying tail, unpinned)

`--shape ledger --head-records 80`; the 80-record ledger head is 11890 chars of the body,
constant on every turn by construction. Pairwise comparison of the captured request texts:
every pair of turns shares its first **11906 chars** (the head plus
`{"role":"user","content":"Branch L: turn `) out of 11989 — 99.3 % of the request is
byte-identical across all four turns. Only the tail digit and its answer differ.
Every step status 200, `input` = 3093 throughout.

| # | at | Δ (ms) | sha256 | cache_read | step |
| --- | --- | --- | --- | --- | --- |
| 1 | 22:45:27 | — | `24ccf46f` | 3040 | ledger turn 1 |
| 2 | 22:45:28 | 718 | `28f3b02d` | **0** | turn 2 (tail diverges, head constant) |
| 3 | 22:46:28 | 60501 | `e605c3ee` | **3072** | turn 3 after 60 s gap |
| 4 | 22:51:29 | 300893 | `b72229cd` | **0** | turn 4 after 300000 ms idle |

This run establishes the phenomenon and its instability in one table: a constant head is
read from cache on turn 1 (3040) and turn 3 (3072), and is *not* read on turn 2 (+718 ms)
or turn 4 (+301 s), although the head bytes are identical in all four requests. A cache
entry that existed 0.7 s earlier is not reachable 0.7 s later, so these misses cannot be
TTL expiry — the plausible cause is that the router placed the request on a different
upstream (OpenRouter load-balances across `deepinfra`, `siliconflow` and `coreweave`, each
with its own cache), which this run cannot prove because the capture record stores no
response body and therefore no `provider` field. That is what the pinned replicates in §5
exist to separate.

Two honesty notes on this table. Turn 1's 3040 shows that a cache entry for those exact
bytes already existed at the serving origin when the run started — it is **not** a cold→hit
transition for this run, and the artifacts do not say which earlier request put it there
(the prefix run's first request, sent in the same second, read 0, so a shared entry was not
in play for it). And a `cache_read` of 0 on a request whose head is byte-identical to a
request that just hit is a *miss*, not an absence of caching: it rules out a single shared
cache entry for those two requests, and nothing more.


## 5. Pinned replicates (`--shape repeat`, origin pinned to DeepInfra)

Three independent runs, each five distinct tails at ~20 000 ms spacing over the same
constant 80-record head, then a sixth turn after 301 000 ms idle. Every request body is
12 044 bytes, and every pair of requests in a run shares its first **11 972 chars** — the
ledger head plus `{"role":"user","content":"repeat turn `; only the tail word and its
answer differ. So each turn is a *different* request whose head is byte-identical to every
other turn's head, which is the `K` of `P = K ⊕ Δ`.

The pin was sent on every request as `provider: {"order": ["deepinfra"],
"allow_fallbacks": false}`. It was **accepted, not dropped**: every successful response
carried `provider: "DeepInfra"`, and the one failure in the ladder was DeepInfra's own
`521` (`{"error":{"message":"Provider returned error","code":521,"metadata":{"raw":"error
code: 521\n","provider_name":"DeepInfra","is_byok":false}}}`). The provider label is
therefore both requested and observed, and the hits below come from one origin. (For
contrast, pinning the slug `deepseek` was rejected outright: `404 No endpoints found for
deepseek/deepseek-chat-v3.1. Every candidate endpoint was removed during routing: Filter by
Fallback removed deepinfra/fp4, siliconflow/fp8, coreweave/fp8.`)

| run | turn 1 (warm) | +20 s turns 2–5 (read) | +301 s turn 6 (read) | provider |
| --- | --- | --- | --- | --- |
| repeat-1 | 3040 | 3040, **521 upstream failure**, 3040, 3040 | 3040 | DeepInfra |
| repeat-2 | 3040 | 3040, 3040, 3040, 3040 | 3040 | DeepInfra |
| repeat-3 | 3040 | 3040, 3040, 3040, 3040 | 3040 | DeepInfra |

Denominators, counted honestly:

- **20 s interval: 11 of 11 successful trials hit.** Twelve turns were sent; repeat-1
  turn 3 returned `521` and is excluded — it is an upstream transport failure, not a miss,
  and its usage fields are `null`, not 0.
- **301 s interval: 3 of 3 successful trials hit**, waited 301 002 / 301 004 / 301 013 ms.
- Turn 1 of every run read 3040 as well, but it is a **warm start**: the same request bytes
  had just been sent by the pin-validation call and by the previous run, so it is evidence
  the head is cached, not evidence about a cold→hit transition.
- `cache_read` is 3040 on a 3092-token input, i.e. the whole head and none of the ~52-token
  tail: the cache reads exactly `K`, and `Δ` is never served from cache.

Comparing §4 with §5 is the whole finding: the same constant head, the same route, the same
model, missed on 2 of 4 unpinned turns and hit on 11 of 11 pinned turns. The unpinned runs
**carry no origin label at all** (the capture record stores no response body, and those runs
predate the client-side `provider` capture), so their misses are consistent with, but do
not prove, origin variance.

**Selection provenance, because it bounds how far this finding travels.** The pinned origin
was not pre-registered. `deepseek` was tried first and rejected with the `404` quoted above,
which lists exactly three candidate endpoints; DeepInfra was then taken from that list,
*after* the unpinned misses in §4 had already been observed, and siliconflow and coreweave
were never probed. So §5 establishes that **one origin out of three available candidates**
caches the constant head — a property of DeepInfra's cache, not of the route as a whole.
The wire runs are also unpriced: the capture record stores no response body and therefore no
`cost`, so the billed amount is not known beyond "short completions over tens of requests",
unlike the T9 arm which reports real `usage.cost`. Neither point affects the per-step
`cache_read` figures, which are provider-reported counts carried verbatim.

## 6. Regression leg: a compressed upstream answer stays decodable at the client

`tools/wire-capture/proxy.ts` forwards with `fetch`, which decodes a compressed upstream
body into `bodyOut`. Re-emitting the upstream's `content-encoding` header with the decoded
bytes labels plain bytes as compressed and every client fails to decode them (observed as
`ZlibError`). The fix at `tools/wire-capture/proxy.ts:238` skips that one header when it
replies. `checks/wire-capture.ts` now pins it with `compressedUpstream()`: a `node:http`
stub answers every POST with a gzip body, `content-encoding: gzip` and
`content-length: <compressed>`, the probe sends a request through `startCapture`, and four
assertions follow:

- the client-visible response carries no `content-encoding`;
- the client body decodes (any decode error is captured and reported, not thrown);
- the capture counts the decoded bytes the client receives (198, i.e. the payload length);
- usage still parses (`dialect=anthropic input=7`).

Before/after evidence that the assertion is not vacuous:

| proxy state | result |
| --- | --- |
| `content-encoding` skip disabled at `tools/wire-capture/proxy.ts:238` | `FAIL` ×2 — `ZlibError fetching "http://127.0.0.1:39097/v1/messages"`, exit 1; the capture still recorded 198 bytes and `input=7` |
| skip restored | `PASS`, 56 assertions (52 pre-existing + 4 new) |

The suite is green with the fix and red without it, which is the criterion for a repair.

## 7. Verification performed

| command | outcome |
| --- | --- |
| `bun checks/wire-capture.ts` | `PASS`, 56 assertions, 22 records vs 22 requests |
| `bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh t2 'bun checks/typecheck.ts'` | `PASS`, tsc 7.0.2, 115 files, 0 diagnostics |
| `bun checks/pin.ts` | `FAIL` — `expected=3e4b2cbf4c561b60b5d8416cc9040ff94948e21d actual=ec4c5f3a12aa9fd93808694f3df0d6bd1afa4373` (see §9) |

## 8. What these numbers do not support

- **No production-route claim.** One model, one router, one day, one account. The spec's
  Stage 1–3 sequence still governs what may be claimed downstream.
- **No hit-rate claim.** At most six trials per interval per origin; a proportion over six
  trials is a description of these six trials, not a rate.
- **No `cache_write` figure.** This dialect does not report it (`null`, not 0), so write
  economics cannot be computed from these captures.
- **No claim about other routes or other upstreams.** The ledger misses in §4 are shown to
  be consistent with origin variance, not with a universal per-route cache.
- **No claim that `P = K ⊕ Δ` is economical.** The measurements say a constant head is
  reusable on this route; they do not price the registry machinery.

## 9. Residual findings outside this ticket's authority

`bun checks/pin.ts` fails: `project/acp-rust.rev` names `3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`
("Drop the kernel's unused tier-share gate") while the sibling checkout
`/mnt/vault/workspaces/acp-rust` sits at `ec4c5f3a12aa9fd93808694f3df0d6bd1afa4373`
("tests: pin the multi-op batch contract and its durable-failure behavior", reflog entry
`2026-11-18 08:14:52 merge feat/perf-prototype`). The checkout is clean; it was moved on
2026-11-18, before this ticket, by kernel work. `project/` and the pinned checkout are
outside this ticket's write scope, so the pin was not touched: updating the revision file
is an operator/parent decision, not a fix this ticket may make.

## 10. Answers, and the line-87 gate

**(a) Does a large constant ledger head hit the wire cache?**

Yes on this route when the serving origin is held fixed, and not dependably when it is not.
The measured head is 11 890 chars of a 11 989-byte body (99.2 % of the request), about
3 040 of the 3 093 input tokens.

- Pinned to DeepInfra: `cache_read` = 3 040 on **11 of 11** successful trials at 20 s and
  **3 of 3** at 301 s, across three runs, with the request head byte-identical and the tail
  different every time (§5). The whole head is read; the ~52-token tail is not.
- Unpinned: the same head read 3 040 and 3 072 on two turns and **0 on two others**, one of
  them 718 ms after a hit (§4). Those runs carry no origin label, so the misses are
  consistent with origin variance and are not proof of it. What they do establish is that
  an unpinned constant head gives **no dependable hit**, and that a `0` is a miss on a cache
  that demonstrably exists, not evidence that the route does not cache.

**(b) Does non-consecutive prefix reuse yield usable hits, and what is the real idle TTL?**

Non-consecutive reuse is measured, twice over. Exact-byte: A → B → A returned
`cache_read` 3 040 on the second A, 60 578 ms after A first and behind a request that
diverged mid-conversation (§3). Constant-head/different-tail: every pinned turn shares the
head with a *different* request, i.e. `K` constant and `Δ` varying, and hit (§5). So the
`P = K ⊕ Δ` premise — a retained prefix reads from cache when the same bytes are presented
again, even when other requests intervened — holds on this route.

Real idle TTL: **no miss was observed at any interval measured.** Hits at 300 675 ms (§3
step 5) and at 301 002 / 301 004 / 301 013 ms (§5 turns 6). The longest idle interval with
a hit is 301 013 ms; the shortest interval at which caching was shown is a 718 ms gap where
the following request *missed* — but that miss is origin-consistent, not a TTL expiry,
because a 60 501 ms gap on the same head hit in the same run. The honest statement is:
**TTL ≥ 301 s on DeepInfra, upper bound not measured**; no value beyond 301 s is claimed.

**Other numbers.** `cache_write` is `null` on every step (dialect does not report it), so no
write cost is derived. The 52-token tail is never cached, so a head-plus-tail request's
saving is the head only: 3 040 of 3 092 input tokens (98.3 %) in the prefix run.

**Gate verdict (spec line 87: "build it only if target routes demonstrate usable
non-consecutive cache hits within realistic idle intervals").**

For the route measured — OpenRouter `deepseek/deepseek-chat-v3.1` served by DeepInfra — the
gate's evidence condition is **met**: non-consecutive prefix reuse returns provider-reported
cache reads, repeatably, at 20 s and at 301 s idle, on a head that is 99 % of the request.

Two qualifications belong with that verdict, and neither is mine to waive:

1. *One route is not "target routes".* This is one model behind one router on one day; the
   gate's plural is unaddressed by this measurement.
2. *The hit is origin-bound unless the caller pins.* Unpinned, 2 of 4 turns missed with no
   way to attribute the miss. A prefix registry that assumes hits will be wrong on roughly
   this fraction unless the route is pinned or the registry tracks the serving origin.

The measurement therefore discharges the gate's *empirical* condition for this route and
leaves the scope of the gate ("target routes") and the pinning policy to the spec owner.
