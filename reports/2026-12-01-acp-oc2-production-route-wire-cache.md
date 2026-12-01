# ACP-OC2 — production-route cache measurements (opencode-go)

Tickets `prl-810ff5` (T2 follow-up) and `prl-008eb5` (T9 follow-up). Parent spec:
`/mnt/vault/system/Meta/reports/2026-11-30-acp-oc2-ledger-context-projections/spec.md`
(the prefix-registry gate at line 87, the production-claim bar at line 102).

Status of this document: **measurements only, from the production route.** The route is
`opencode-go/deepseek-v4.1-flash` reached through the harness's own credential via
`/app/dist/opencode-linux-x64/bin/opencode run`. On this route the only wire evidence
available is the provider-reported usage counters recorded per session in
`/mnt/vault/system/opencode/local/share/billion-context/sessions/index.db`
(`namespace = 'opencode'`, `stats_json`: `requests`, `inputTokens`, `cachedTokens`,
`outputTokens`, `lastInputTokens`). Request and response bytes are **not** capturable
here — the local proxy in `tools/wire-capture/proxy.ts` cannot be pointed at this route
because every stored `opencode.ai` key is expired (see §5). So byte identity below is
established from content hashes in the same store, not from wire bytes, and no claim here
rests on a captured body.

Nothing here authorises provider spend beyond the CLI runs listed in §2; §5 records the
one spend that was made earlier and the authority problem attached to it.

## 1. The shape measured

Every `opencode run` turn sends the full conversation: a constant head (system prompt,
tool definitions, prior turns) plus a divergent tail. The production question for T10 is
whether a *given head* is read from the provider's cache, and whether that survives an
idle interval and a divergence of the tail.

`cachedTokens` in `stats_json` is the provider's own prefix-cache counter. `cachedTokens =
512` on a first turn is the initial block write, i.e. a baseline that carries no reuse.

## 2. Fresh sessions, identical user text (cross-session arm)

Five one-shot sessions, 2026-12-01 UTC, `opencode run` without `--session`:

| start | session | input | cached | out | role |
|---|---|---|---|---|---|
| 05:40:06 | `ses_dcfe1fc17ffegWEw7dITNAkcUP` | 13302 | 512 | 3 | A1 |
| 05:41:06 | `ses_dcfe1037cffeYB7Q4mhJmJUcqf` | 13539 | 512 | 3 | B1 |
| 05:42:14 | `ses_dcfdffc82ffetI9yEeKXRO7N4g` | 13534 | 512 | 3 | A2 |
| 05:47:17 | `ses_dcfdb5b4cffewYD4aMLkdYjC3A` | 13534 | 512 | 3 | A3 (+303 s) |
| 05:47:20 | `ses_dcfdb515cffeLWofEwdfuViiTJ` | 13539 | 512 | 3 | B2 |

All three `ready` sessions carry the same first-user-message hash
`dde6d27fce603f7bcab3954d7777998df18c63e89dc18c847d14001c390471ae`. The system prompt
fingerprint stored beside each session settles whether the head was identical:

| session | `systemFp.fp` | `systemPromptTokens` | input | cached |
|---|---|---|---|---|
| A1 `ses_dcfe1fc17ffegWEw…` | `1c003454c744002a` | 14332 | 13302 | 512 |
| A2 `ses_dcfdffc82ffetI9y…` | `9555c49495548f7a` | 14528 | 13534 | 512 |
| A3 `ses_dcfdb5b4cffewYD4…` | `9555c49495548f7a` | 14528 | 13534 | 512 |

A2 and A3 therefore carried a **byte-identical system prompt** and an identical user
message, 303 s apart, and each still read 512 of ~13.5K. A1 differed because its system
prompt was an earlier revision. A further pair 23 s apart with an identical prompt
(`"Reply with exactly: alpha"`, 08:12:11 `ses_dcf56b20dffe7SUQ…` 13532 in / 512 cached,
08:12:34 `ses_dcf56599dffeXi0B…` 13529 in / **2048** cached) shows at most two 1024-token
blocks reused between two independent sessions.

So this arm is **not** confounded: across independent gateway sessions, an identical head
yields 512 (3.8%) at 303 s and 2048 (15%) at 23 s — not a usable hit. Cross-session
non-consecutive reuse is therefore **not observed** on the production route; only a
session *lineage* (`--session` continuation or `--fork`) reads the head (§3, §4).

## 3. Same session, 23 m 41 s idle (constant-head arm)

Session `ses_dcf776647ffefnOb6dwCaFf0aC`, created 07:36:33 (turn 1: 13302 in / 512 cached
/ 3 out). Turn 2 issued at 08:00:14 and completed 08:00:23, **23 m 41 s** after turn 1:

```
requests 1 → 2, inputTokens 13302 → 26689, cachedTokens 512 → 13824,
outputTokens 3 → 6, lastInputTokens 13387
```

Turn-2 delta: **13387 input, 13312 cached (99.4%), 75 fresh, 3 output**. The constant head
is read from the wire cache across a ~24-minute idle on the production route.

## 4. Fork: same head, new session id, divergent tail (branch arm)

`opencode run --session <parent> --fork …` copies the parent's messages into a new
session id and appends a divergent turn. `parent_session_id` is **not** set on these
children, so they are located by `created_at`.

| created (UTC) | session | input | cached | cached % | gap from head warm |
|---|---|---|---|---|---|
| 08:00:25 | `ses_dcf618056ffeopUCcvztE8eJGw` (probe3 fork) | 14409 | 8064 | 56.0% | +2 s |
| 08:00:42 | `ses_dcf613709ffeJToN0s9eHSuh7k` | 14409 | **14336** | **99.5%** | +19 s |
| 08:00:49 | `ses_dcf6122c9ffeP6xMzhCNUQUNsZ` | 14409 | **14336** | **99.5%** | +26 s |
| 08:03:27 | `ses_dcf5eb08bffeg9v70nNee6tiTK` | 14408 | **14336** | **99.5%** | +3 m 04 s |
| 08:19:38 | `ses_dcf4fe069ffe0M8blRE4FTC7D7` | 14408 | **14336** | **99.5%** | +16 m 11 s |

The 08:00:42 fork's message list is the parent's three messages (user
`dde6d27fce60`, assistant `5a6280794eb2`, user `9286c1acb537`) plus assistant
`06b6085b75af`, user `8e2a7867434d`, `3e95b8154895`, `8ae6b510b843` — a byte-identical
head followed by a different tail. 14336 = 14 × 1024, i.e. the cache served whole 1024-token
blocks of the head and never the divergent tail.

The 08:00:25 fork read only 8064: it fired two seconds after the parent's turn-2 finished,
before the provider had finished writing that turn's blocks. Ordering, not a rejection.

The 08:19:38 fork is the idle arm: launched 16 m 11 s after the parent's last turn, with the
same `systemFp.fp` `1c003454c744002a` and the parent's seven messages carried into it, it still
read 14336 of 14408 (99.5%). Branch reuse therefore survives a 16-minute idle on this route.

## 5. Cost on the real tariff

Tariff per Mtok: input 0.15, cache read 0.003, output 0.60; ×2 when the request is UTC
Mon–Fri inside 01:00–04:00 or 06:00–10:00 (2026-12-01 was a Tuesday, so the 07:36–08:03
runs sit inside the doubled window).

| request | fresh | cached | out | cost (×2 window) | same tokens with no cache |
|---|---|---|---|---|---|
| turn 2 (08:00:23) | 75 | 13312 | 3 | US$0.000106 | US$0.004027 |
| fork (08:03:27) | 72 | 14336 | 3 | US$0.000111 | US$0.004031 |

The ratio is the tariff, not the model: at 0.003 vs 0.15 per Mtok, a cached token costs
1/50 of a fresh one, so a head that hits is nearly free and a head that misses costs ~2.0
milli-US$ at 13.5K tokens.

## 6. What is established, and what is not

Established on the production route:

1. A constant head is served from the provider cache on a same-session continuation after
   a 23 m 41 s idle (13312 of 13387 input tokens cached).
2. A `--fork` of that session — a new session id carrying the inherited head with a
   divergent tail — is served from the cache (14336 of 14409 at +19 s, +26 s, 14336 of 14408
   at +3 m 04 s, and 14336 of 14408 at +16 m 11 s). That is the `P = K ⊕ Δ` *shape*, but it
   is a lineage, not an independent request.
3. Cache accounting is block-quantised (13312 = 13 × 1024, 14336 = 14 × 1024) and the
   divergent tail is never counted as read.
4. **Negative, and decisive for T10:** an *independent* session sending the same head reads
   512 of 13534 (3.8%) at +303 s and 2048 of 13529 (15.1%) at +23 s. Identical
   `systemFp.fp` and identical user-message hash between A2 and A3 (§2) rule out head
   divergence, so non-consecutive cross-session prefix reuse yields no usable hit on this
   route. The historical prefix registry (`P = K ⊕ Δ` across separate conversations) is
   therefore not served by the production cache as measured here.

Not established, and not claimed:

1. *Why* independent sessions miss while a fork hits. Identical system prompt and user
   message across A2/A3 (§2) rules out head-byte divergence as the explanation and points
   at a cache key that includes the gateway session identity, but the header value is not
   logged (`grep -c x-opencode-session` over `/root/.local/share/opencode/log/opencode.log`
   → 0), so the mechanism is inferred, not measured.
2. Any byte-level statement about the production request body: no body is capturable on
   this route, so identity rests on stored content hashes and system fingerprints.
3. Reuse across an idle interval longer than 16 m 11 s for the branch arm: measured to
   16 m 11 s (99.5%); a 1 h and a multi-hour interval were not probed, and the one 6 h
   05 m gap visible in this session's own request log ended in a TTL expiry.
4. Anything about other models, other providers or the OpenRouter route's cache behaviour
   beyond what `2026-11-30-acp-oc2-wire-capture-live-route.md` already states.

## 7. T9 on the production route

The T9 seam (`plugin/checkpoint.ts`, `acp_ledger`, expectation line appended once per
response) is implemented in this workspace and green in `checks/`. It is **not loaded in
the running harness**: `/mnt/vault/system/opencode/config/cli/opencode.json:176` lists
only `@slkiser/opencode-quota` for this checkout and its root-level `plugins` array
(`:207-210`) names only `config/plugin-src/parent-child-messaging`,
`config/plugin-src/biometric-approver` and `config/plugins/billion-context` — the
workspace plugin under `/mnt/vault/workspaces/acp-oc2/plugin/index.ts` is not referenced at
all. So no production turn can exercise `acp_ledger`: wiring it into the live server means
adding that path to the config and restarting the session host, which is a session-host
safety action the operator must take from outside this session. The live-model arm reported in
`2026-11-30-acp-oc2-t9-ledger-tool-live-adherence.md` therefore remains the only measured
adherence figure: it ran on the OpenRouter route with real `usage.cost`, `acted` stayed
`null` behind `ACTION_BLOCKER` (fold avoidance was observed, a ledger tool choice was
not), and it is a proxy-route result the spec's production bar does not admit.

Spend on that arm was US$0.035676; the ceiling of US$2 recorded in its brief was written
by the agent, not the operator, and is recorded as such at
`reports/2026-11-30-acp-oc2-t9-ledger-tool-live-adherence.md:89`.
