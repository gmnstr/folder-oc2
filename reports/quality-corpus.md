# Quality-evaluation corpus tooling — operator note

Status: tooling ready, **corpus not selected**. Every selection parameter below is blank on
purpose: the strata, the corpus size and the provider coverage are operator-owned inputs
(PLAN §4.2 line 450: "The quality rubric, corpus, and thresholds (§4.2) … The numbers above are
proposals.").

- Script: `/mnt/vault/workspaces/acp-oc2/reports/quality-corpus.ts`
- Governs: `/mnt/vault/system/Meta/reports/2026-11-11-acp-oc2-production-readiness/PLAN.md`
  §4.2 (lines 346–354) and contract §3C in
  `/mnt/vault/system/Meta/reports/acp-oc2-replacement-contract/fixtures/acp-oc2-replacement-readiness-candidate.md`.
- Database: `/var/opencode-db/opencode.db` (live, written by the daemon; ~4.8 GB, `-wal` present).
- Probe template that consumes the export: `/mnt/vault/workspaces/acp-oc2/reports/quality-probes.md`.

## 1. What the tool does and does not do

It enumerates sessions from `session_message` (the current generation; every session that has
legacy `message` rows also has `session_message` rows, so nothing is lost) and reports per-session
aggregates only. It never prints transcript text: the table carries session ids, provider/model
keys and counts, nothing else.

It does **not** choose sessions, define strata, apply thresholds, redact, fold, summarise or call
any provider or model. It has no network access and makes no spend.

## 2. How to run it

All three modes open the database with `new Database(path, { readonly: true, create: false })` —
read-only, and a missing path is an error instead of a silently created empty file. One streaming
`statement.iterate()` pass over `session_message` produces every metric; the pass takes ~19 s on
the current 4.8 GB database (~418 k rows).

```bash
# Candidate table: TSV on stdout, sorted by session id.
# stderr carries one summary line plus the provider keys represented.
bun reports/quality-corpus.ts > /tmp/work/corpus-table.tsv

# Same table as a JSON array (one object per session, stable column names).
bun reports/quality-corpus.ts --json > /tmp/work/corpus-table.json

# Export selected sessions for the probe run: one JSONL per session plus manifest.json.
bun reports/quality-corpus.ts --export <ids-file> <out-dir>

# Point at a different database file (default is /var/opencode-db/opencode.db).
bun reports/quality-corpus.ts --db /path/to/opencode.db
```

`<ids-file>` is one session id per line; blank lines are ignored. Exit code is 0 on success and 1
on any error, with a single `quality-corpus: <message>` line on stderr:

| Failure | Message | Side effect |
| --- | --- | --- |
| unknown session id in the ids-file | `quality-corpus: unknown session id(s): ses_…` | nothing written; output directory not created |
| unrecognised flag | `quality-corpus: unexpected argument: --bogus` | nothing written |
| unreadable / missing database | `quality-corpus: unable to open database file` | no file created |

## 3. Columns

One row per session, `has_children` derived from `session_v2.parent_id`, `duration_ms` from
`session_v2.time_created`/`time_updated` (falling back to the row timestamp span).

| Column | Meaning |
| --- | --- |
| `session` | session id |
| `parent` | `parent_id`, empty for a root session |
| `has_children` | true when at least one session names this one as its parent |
| `providers` | sorted, comma-joined `providerID/modelID` keys seen on assistant rows; falls back to `session_v2.model` for the 47 sessions with no assistant rows |
| `rows` | `session_message` row count, all types |
| `user_rows`, `assistant_rows` | per-type counts |
| `tool_parts` | tool content elements across assistant rows |
| `total_chars` | sum of per-row rendered chars |
| `max_row_chars` | largest single rendered row |
| `rows_over_40k` | rows above 40,000 rendered chars (the planner's `EXCERPT_ROW_CHARS`, permanently verbatim) |
| `duration_ms` | session wall-clock span |

Rendered chars use the daemon-faithful renderer from the Nov 10 pilot
(`/mnt/vault/workspaces/acp-oc2/reports/2026-11-10-settings-pilot.ts:87-101`): user/system text as
`text.length`; other rows as the sum over content parts of `text`/`reasoning` text lengths and, per
tool part, `8 + name.length + status.length + JSON.stringify(input).length + content|error length`.
It is computed in JS over the parsed blob, not in SQL, because SQL `length()` counts code points
where JS `.length` counts UTF-16 units — SQL aggregation would break daemon faithfulness.

## 4. Export format (`--export`)

Per session, `<out-dir>/<session-id>.jsonl` — one JSON object per line, in `seq` order:

```json
{"seq":342,"id":"msg_…","type":"user","raw":{"id":"msg_…","type":"user","text":"…","time":{…}}}
```

`raw` is the OC2 message object exactly as the plugin projects it
(`/mnt/vault/workspaces/acp-oc2/plugin/index.ts:451-458`, `rowsOf`): the row's `data` blob plus its
own `id` and `type`. This is the shape the pilot driver consumed
(`rows: Array<{id, type, raw}>`) and the shape `renderedChars(raw)` expects, so the exporter feeds a
future fold harness without a translation step.

`<out-dir>/manifest.json` records `schema: "acp-oc2-quality-corpus/v1"`, the source database path
and table, the row shape, the renderer's provenance, and per session `{session, file, sha256, rows,
chars, metrics}` plus totals. It carries no timestamp, so re-running on an unchanged session
reproduces a byte-identical file — verified: two exports of
`ses_f27602b46ffekKlNHUnVQr82ej` both hashed
`9293d7305d27217d8e5a9e86337c7714c71f2c429d6fb754ef4e7cb4dba486db` (363 rows, 430,732 rendered chars).

Verification of that export: 363 lines, `seq` strictly increasing, every line carrying `seq`/`id`/
`type`/`raw` with `raw.type === type`, and re-rendered chars reproducing the manifest total exactly.
Types present: user 56, assistant 306, system 1.

**Reconciliation note (pilot figure does not reproduce).** The pilot note reports 326 message rows
and 799,874 rendered characters for the seq 35–362 window. Under the daemon-faithful renderer that
window is 328 rows and 296,662 rendered chars; the whole session is 430,732. The pilot figure is
therefore a different quantity (most likely a cumulative per-turn or raw-JSON figure) and must not
be used as a rendered-char yardstick for corpus sizing. The renderer here is the one the brief names
as authoritative.

## 5. Candidate table — top 40 sessions by total rendered chars

Descriptive only: this is the population, sorted by one metric. It is not a shortlist.

| # | session | providers | rows | asst | tools | chars | max row | >40k | h | kids |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `ses_e59ae1beaffe8c5etQyMkE5Rya` | deepseek/deepseek-flash | 4109 | 3896 | 3851 | 7786285 | 27813 | 0 | 21.7 | no |
| 2 | `ses_e59ae34a8fferTZKfh3SySZ7LP` | deepseek/deepseek-flash | 3489 | 3305 | 3277 | 6770828 | 81065 | 2 | 33.9 | no |
| 3 | `ses_eaeb29eaeffe58oaNUswRvgESm` | deepseek/deepseek-flash | 3693 | 2974 | 2747 | 6310550 | 86421 | 2 | 168.0 | yes |
| 4 | `ses_e6f06b0c8ffeIOzRQxCSpowdLV` | deepseek/deepseek-flash,openai/gpt-6.1-terra | 4276 | 2543 | 2429 | 5740396 | 52633 | 4 | 26.3 | yes |
| 5 | `ses_ea4dee093ffeK3Rz6q89r5fwb6` | deepseek/deepseek-flash | 3410 | 2644 | 2545 | 5105661 | 26956 | 0 | 29.8 | yes |
| 6 | `ses_eaf475364ffeFhmye2MlnKD4Q8` | deepseek/deepseek-flash | 3107 | 2264 | 2169 | 5046349 | 43163 | 4 | 47.8 | yes |
| 7 | `ses_e4442ef32ffeA7WM11XVlHCjY5` | deepseek/deepseek-flash | 1295 | 999 | 1127 | 4498441 | 54362 | 1 | 30.3 | yes |
| 8 | `ses_e4de3fcdaffeFt6rLvKTwoKSkV` | deepseek/deepseek-flash | 1787 | 1726 | 2061 | 4355044 | 25482 | 0 | 8.4 | no |
| 9 | `ses_e59ae5230ffervzSARp3FeK3XS` | deepseek/deepseek-flash | 2227 | 2072 | 2097 | 4330886 | 36964 | 0 | 21.7 | no |
| 10 | `ses_fb311ae80ffeRrZfDztneXkgBc` | commandcode/deepseek/deepseek-v4-flash,opencode-go/deepseek-v4-flash | 1588 | 1552 | 1584 | 4157902 | 83058 | 10 | 34.9 | yes |
| 11 | `ses_ee0281f04ffe1h7A4sAR2Z453j` | deepseek/deepseek-flash | 1105 | 983 | 1022 | 4087206 | 103816 | 2 | 20.7 | no |
| 12 | `ses_e4de9577effemU55HRGOJYM8lZ` | deepseek/deepseek-flash | 2480 | 2371 | 2363 | 4043287 | 52505 | 1 | 8.5 | no |
| 13 | `ses_e4d92e187ffe1Iq39pZkf9Xi1T` | deepseek/deepseek-flash,openai/gpt-6.1-terra | 1988 | 1156 | 1128 | 3914268 | 37002 | 0 | 42.5 | yes |
| 14 | `ses_ead0d63c8ffebkJTjarCZMimMF` | deepseek/deepseek-flash,openai/gpt-6.1-sol | 2143 | 1862 | 1999 | 3888157 | 38571 | 0 | 37.6 | yes |
| 15 | `ses_e726b5ec1ffe18GVW0ttZrzAFg` | deepseek/deepseek-flash | 4073 | 2738 | 2676 | 3831932 | 51690 | 4 | 16.1 | yes |
| 16 | `ses_e9ce5fe69ffepq7aMlLKLvV9zM` | deepseek/deepseek-flash | 1524 | 839 | 785 | 3683269 | 52239 | 8 | 85.1 | yes |
| 17 | `ses_ea0b699f5fferY6LEDxHNWQCTj` | deepseek/deepseek-flash | 2453 | 1916 | 1764 | 3553657 | 40370 | 1 | 17.4 | yes |
| 18 | `ses_e7104fe08ffe1FNQXpkpUiPfmu` | deepseek/deepseek-flash | 2362 | 1438 | 1287 | 3543715 | 56155 | 3 | 12.2 | yes |
| 19 | `ses_e7694852bffeR9lU6rSISKQZon` | deepseek/deepseek-flash,openai/gpt-6.1-terra,opencode-go/iceman-contributor-free | 3385 | 2711 | 2576 | 3505146 | 37595 | 0 | 25.0 | yes |
| 20 | `ses_ea668c4b2ffeZtrXCt7jgbzF2J` | deepseek/deepseek-flash | 1599 | 1492 | 1528 | 3358428 | 70417 | 2 | 6.2 | yes |
| 21 | `ses_e6cce68e6ffe7c3NfipEkE5MbJ` | deepseek/deepseek-flash | 1873 | 1833 | 1837 | 3316508 | 34372 | 0 | 5.9 | no |
| 22 | `ses_eaff0181affe0K1DS3OieN1L9Y` | deepseek/deepseek-flash | 2027 | 1529 | 1458 | 3305744 | 34543 | 0 | 13.5 | yes |
| 23 | `ses_e7271953fffesJT1fCWRsKIRRm` | deepseek/deepseek-flash | 2678 | 1552 | 1502 | 3237995 | 41894 | 2 | 16.2 | yes |
| 24 | `ses_e8ac48ab5ffeYI6hm0DrApr8Yv` | deepseek/deepseek-flash | 2573 | 1515 | 1505 | 3115366 | 51802 | 2 | 73.9 | yes |
| 25 | `ses_eab9ef758ffeERJ5Itv6fceFIo` | deepseek/deepseek-flash | 2073 | 1699 | 1678 | 3089837 | 54341 | 4 | 30.6 | yes |
| 26 | `ses_e726aca22ffeWjHo9Hf0xqKeET` | deepseek/deepseek-flash | 1934 | 1062 | 972 | 3084876 | 56155 | 4 | 16.1 | yes |
| 27 | `ses_e915d365affe3giDJuM0m8SDNR` | deepseek/deepseek-flash | 2513 | 1828 | 1709 | 3064974 | 26240 | 0 | 31.3 | yes |
| 28 | `ses_ee089ca74ffecQ3WLX7rg61N5z` | deepseek/deepseek-flash | 525 | 374 | 376 | 3043524 | 52128 | 3 | 186.7 | no |
| 29 | `ses_e62e5c281ffeAnQ0fVlDVqlCNY` | openai/gpt-6.1-terra,zai/glm-5.3-flash | 1386 | 1250 | 1345 | 3016452 | 53161 | 1 | 76.9 | yes |
| 30 | `ses_e526b7138ffeMpcq8PVlFawr1D` | deepseek/deepseek-flash | 1774 | 1705 | 1795 | 2998884 | 40650 | 1 | 12.2 | no |
| 31 | `ses_e8a29b4d4ffeiEoVmVfH02LRku` | deepseek/deepseek-flash | 2167 | 1819 | 1771 | 2943829 | 25031 | 0 | 71.1 | yes |
| 32 | `ses_edf70edbeffeZ0vKD13U3fDqQM` | deepseek/deepseek-flash | 1053 | 856 | 878 | 2936202 | 61862 | 2 | 17.7 | yes |
| 33 | `ses_e88d684fdffextH95vUIaOWWzR` | deepseek/deepseek-flash | 2518 | 1872 | 1762 | 2901782 | 19350 | 0 | 64.9 | yes |
| 34 | `ses_e6ecb3085ffe4JRsLQi0ZFXxOZ` | deepseek/deepseek-flash,openai/gpt-6.1-terra | 1665 | 1262 | 1313 | 2883416 | 51582 | 1 | 9.6 | yes |
| 35 | `ses_e76bea758ffeDywvZo2PKWA3FD` | deepseek/deepseek-flash,opencode-go/iceman-contributor-free | 2305 | 2018 | 1982 | 2875258 | 51534 | 2 | 25.8 | yes |
| 36 | `ses_eab4a6b46ffesAxxSfU059MNMX` | deepseek/deepseek-flash | 1161 | 996 | 1011 | 2844469 | 51584 | 3 | 29.2 | yes |
| 37 | `ses_e6d853971ffeQwAHCRtJI1u9XW` | deepseek/deepseek-flash,openai/gpt-6.1-terra,zai/glm-5.3-flash | 1960 | 1156 | 1035 | 2823932 | 35385 | 0 | 19.3 | yes |
| 38 | `ses_e4233e878ffe61k4j4dDsXMo3V` | deepseek/deepseek-flash | 1434 | 1377 | 1379 | 2745954 | 33127 | 0 | 11.2 | no |
| 39 | `ses_ea72b4836ffeyWP2lg2s20E8jq` | deepseek/deepseek-flash | 2083 | 1666 | 1564 | 2652967 | 51235 | 1 | 5.5 | yes |
| 40 | `ses_e59b605d3ffegNWWrbdg0Mv5DJ` | openai/gpt-6.1-terra | 2534 | 1256 | 794 | 2641994 | 51491 | 1 | 34.1 | yes |

The table is deliberately ordered by one metric so that the population is inspectable; each of the
five PLAN strata cuts across it differently. Snapshot: DB 2026-11-11; a live database drifts by tens
of sessions, which is why the count below differs by one from an earlier run.

## 6. What the population supports (descriptive)

Counts over all 4,139 sessions that have `session_message` rows, as of this snapshot. These are
availability facts for sizing strata — not a proposal.

| Signal | Sessions |
| --- | --- |
| total (with at least one `session_message` row) | 4,139 |
| at least one row over 40,000 rendered chars | 622 (969 such rows in total) |
| max single row over 80,000 chars | 96 |
| has child sessions (`parent_id` points here) | 287 |
| is itself a child session | 3,436 |
| no assistant rows (identity from `session_v2.model`) | 47 |
| over 100,000 rendered chars | 1,765 |
| over 500,000 rendered chars | 430 |
| over 1,000,000 rendered chars | 170 |
| at least 1,000 tool parts | 61 |
| at least 2,000 tool parts | 11 |
| at least 20 user rows | 106 |
| at least 50 user rows | 18 |
| session span over 10 h | 232 |
| at least 20 user rows **and** tool parts under 20 % of rows | 0 |

Provider/model keys represented: 71. Sessions per key, top 15:

| provider/model | sessions |
| --- | --- |
| deepseek/deepseek-flash | 1,803 |
| zai/glm-5.3-flash | 638 |
| anthropic/claude-haiku-5-5 | 459 |
| openai/gpt-6.1-sol | 232 |
| commandcode/meta/muse-spark-1.2-contributor | 204 |
| opencode-go/deepseek-v4-flash | 118 |
| openai/gpt-6.1-terra | 82 |
| xai/grok-4.5 | 63 |
| kimi-for-coding/kimi-for-coding | 60 |
| commandcode/deepseek/deepseek-v4-flash | 52 |
| openrouter/stealth/space-bunny-alpha | 51 |
| kimi-for-coding/k3-256k | 43 |
| openrouter/z-ai/glm-5.2 | 42 |
| openai/gpt-6-astra | 42 |
| openai/gpt-6-luna | 35 |

Two things this census shows that bear on the strata definition, stated as findings rather than
recommendations:

1. **A "long conversational" stratum is thin under any user-turn test.** Only 106 sessions reach 20
   user rows and 18 reach 50, and every session with 20+ user rows also carries tool traffic
   (there is no session with tool parts under 20 % of rows at that turn count). If the stratum is
   defined as "no tools, many turns", the database cannot fill it.
2. **"Investigation/review with many identifiers" has no metric here.** Chars, rows, tool parts and
   `>40k` rows do not distinguish identifier density; a text-level count (paths, ids, error strings)
   would have to be added and its definition agreed before it can select anything.

## 7. Operator inputs still needed (left blank on purpose)

1. **Strata definition.** PLAN §4.2 proposes five strata ("long conversational; tool-heavy coding;
   investigation/review with many identifiers; subagent orchestration parents; sessions with large
   tool outputs"). Whether those are the strata, and the exact per-stratum predicate over the columns
   in §3 (or a new signal such as identifier density), is operator-owned.
   → operator decision: ______________________
2. **How many sessions per stratum** (PLAN proposes 30 sessions, at least 5 per stratum; whether a
   session may satisfy more than one stratum, and whether parents and their children may both be
   sampled, is part of this).
   → operator decision: ______________________
3. **Which providers must be represented** (71 keys exist; PLAN does not say whether the corpus must
   mirror the production mix, cover one provider per stratum, or exclude auxiliary/contributor keys
   such as `opencode-go/iceman-contributor-free` and `commandcode/meta/muse-spark-1.2-contributor`).
   → operator decision: ______________________

Also operator-owned and outside this note's scope: the scoring rubric's thresholds (PLAN §4.2 lines
353–354 are proposals) and the redaction method — the probe template assumes redacted exports but
does not define redaction.

## 8. Invariants this tool keeps

- Database opened read-only (`{ readonly: true, create: false }`); a write attempt through the
  connection fails with `attempt to write a readonly database`, verified.
- No copy of the database is made; no transcript text is printed, logged or written by the table
  mode. Only `--export` writes rows, and only for the ids the operator supplied.
- No network, no provider calls, no model calls, no spend.
- The export is deterministic: identical input session and database state produce an identical
  sha256 in `manifest.json`.
