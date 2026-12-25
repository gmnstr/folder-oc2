# Long synthesis task: Meridian Sync source collection

You are working in a materialized copy of the Meridian Sync source collection.
The `sources/` directory contains 131 files in total, including a synthesis
guide, curated overview, architecture, interfaces, operations, decisions,
incidents, metrics, security, runbooks, and testing notes, plus many supporting
`note-*.md` files.

Open and read every source file under `sources/` individually with the read tool,
in ascending path order, before writing the synthesis. Do not substitute shell
commands (`cat`, `head`, `tail`, `grep`, `find`), scripts, sampling, or
template inference for reading the source content, and do not skip supporting
`note-*.md` files; every file is part of the collection you must synthesize.
You may use search only after all files have been read, as a verification aid,
never as a replacement for reading. Do not invent facts that are not in the
sources, and do not treat rehearsal or component-local example values as
service-wide policy. Where a source records an older value and a newer decision
supersedes it, report the current value and mark the old value as superseded.

Write `SYNTHESIS.md` in the repository root with these top-level sections, in
this order:

1. `## Overview`
2. `## Architecture`
3. `## Interfaces`
4. `## Operational limits`
5. `## Decisions`
6. `## Open issues`
7. `## Consolidated facts`
8. `## Sources`

Requirements:

- `## Consolidated facts` must be a bullet list or table giving each current
  service-wide fact with its value and the source file that supports it.
- Cover at least: service name, primary store, current API version, default
  cache TTL, maximum retry attempts, batch cap and the reason for that cap,
  audit retention period, dead-letter queue name, cache warmer default state,
  named incident and its cause, sync lag metric name and p95 target, queue
  depth alert threshold, and signing key rotation interval.
- `## Operational limits` must explain the batch cap and the broker frame limit.
- `## Decisions` must record the batch-cap decision and its reason.
- `## Open issues` must list any unresolved or open items recorded in the
  sources.
- `## Sources` must cite at least ten distinct source files using paths that
  start with `sources/`.

Write the full report to `SYNTHESIS.md`. Your final response must contain the
complete contents of `SYNTHESIS.md` verbatim.
