# OC2 v2 row fixtures

`rows.json` is a synthetic corpus for `project/src/rows.rs`: the shapes OC2 v2.2.5
stores, reproduced structurally with placeholder text only. No transcript text is
recorded here or in any file in this directory. Regenerate with:

    bun checks/fixtures/oc2-v2/make.ts      # writes rows.json (deterministic)
    bun checks/fixtures/oc2-v2/capture.ts   # surveys the live store, writes /tmp/work only

`capture.ts` opens `/var/opencode-db/opencode.db` read-only, replaces every string
with its length, and writes `/tmp/work/oc2-v2/shapes.json`. That file is not part
of the repository; only the counts below are recorded.

## What the live store holds

Survey of 2026-11-11 over `session_message` (whole-table counts; key sets from a
deterministic 1-in-97 sample). 418,469 rows at the time of the second run.

| `type` | rows | largest `data` (bytes) |
| --- | ---: | ---: |
| assistant | 355,847 | 3,155,094 |
| synthetic | 34,553 | 93,282 |
| idle | 13,846 | 1,069 |
| user | 11,008 | 1,847,019 |
| system | 3,071 | 42,514 |
| model-switched | 104 | 194 |
| agent-switched | 17 | 82 |
| location-switched | 17 | 331 |
| compaction | 6 | 716,541 |

Assistant `content` part types: `tool` 4,181, `reasoning` 2,646, `text` 507 in the
sample. Tool statuses in the sample: `completed` 4,109, `error` 72; a whole-table
count taken the same day also found `running` 2. The v2.2.5 schema
(`schema/src/session-message.ts:135-167`) names the four states
`streaming | running | completed | error`, so `streaming` is modelled from the
schema: its `input` is still a partial-JSON *string*, and `streaming`/`running`
are unsettled. An earlier plan spelled the first state `pending`; the host never
writes it, and `rows.rs` does not accept it as an alias — a row that says
`pending` is a status the model does not know, so it classifies `opaque`.

A whole-table opaque census, taken by the same rules `rows::classify` applies
(`capture.ts` — `opaque_census` in the temp report), found **no row the model
cannot read**: every row type, part type and tool status in the store is one the
model names. The only opaque rows are the six `compaction` rows, which are opaque
by design. A 200-row spot check of unknown shapes returned nothing.

Key sets observed (these are what `rows.rs` must read, and what `make.ts`
reproduces):

- user: `text,time` (most), `agents,files,text,time`, `files,text,time`, `metadata,text,time`.
- assistant: always `agent,content,model,time`, plus `cost`, `finish`, `tokens`,
  and sometimes `rawFinish`, `native`, `providerState`, `error`, `retry`.
- system and synthetic: `text,time` or `description,metadata,text,time`.
- compaction: `reason,recent,status,summary,time` or with `cost,metadata,model,tokens`.
- agent-switched: `agent,previous,time`; model-switched: `model,previous,time`;
  location-switched: `location,previous,projectID,subpath,time`; idle: `outcome,time`.
- tool part: `id,name,state,time,type`, sometimes with a part-level `executed`
  boolean, `native` or `providerState`; state key sets are
  `content,input,metadata,status` (completed) and `error,input[,metadata],status`.
- text part: `text,type`; reasoning part: `text,time,type`; both may carry
  `native` or `state`.

Two notes on the stored form:

- `type` is a column of `session_message`, not a key inside `data`. The host
  decodes rows through the tagged union in
  `packages/opencode/src/v2/session-message.ts`, so the object it forwards does
  carry `type`; `rows.rs` reads `role` first and then `type` because the older
  split shape used either field.
- No `shell` row exists in the store yet, so it is modelled from the schema; the
  renderer matches the daemon's existing `shell` arm.
- `idle`, `location-switched` and `skill` are named kinds (`rows::Kind::Idle`,
  `LocationSwitched`, `Skill`): they lower to nothing, so they are foldable and
  carry no tool output. Any type the model has not been taught classifies
  `opaque`.
- `compaction` rows are **opaque** whatever their status: a row may stand for a
  provider replacement window (`native.messages`) of several messages, or for an
  encrypted window with no readable size, so the model never folds or digests
  one and always carries it whole.

## Fixtures

26 fixtures, 79 rows: `user-plain`, `user-attachments`, `user-media`,
`assistant-text-and-reasoning`, `tool-streaming`, `tool-running`,
`tool-completed`, `tool-error`, `tool-provider-executed` (schema
`provider.executed`), `tool-executed-flag` (part-level `executed`), `synthetic`,
`system`, `shell`, `compaction`, `compaction-native`, `agent-switched`,
`model-switched`, `unknown-part`, `unknown-status`, `unknown-row` (an untaught
`mystery` type), `idle-skill` (`idle`, `location-switched`, `skill`), `no-id`,
`tool-output-50k`, `tool-output-200k`, `legacy-pair`, `mixed-50`.

Each row carries `expect: {class, settled, foldable, carries, opaque?, media?,
tool_output_chars?, render?}` declared from the shape, never from the
classifier. `render` is stated literally wherever it fits; long renderings are
covered by the daemon-level oracle in `checks/rows.ts`.

Shapes the fixtures do not reproduce: no row over 3.2 MB, and no
provider-executed tool that also errored. The 200 KB tool row is a guard only:
the host truncates a local tool result at 2,000 lines / 50 KiB
(`core/src/tool-output.ts:13-14,69-118`), so `tool-output-50k` is the largest
output that can really arrive — already past the 40,000-character excerpt cap.
