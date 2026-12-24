# Envelope goldens (WP5)

Byte-exact `Buffer` comparison of what `plugin/projection.ts:checkpointEnvelope`
renders for each case: the two summary cases through `enveloped()`, the rest
through `checkpointEnvelope` directly.
Regenerate with `bun checks/envelope.ts --capture`; a diff here is a decision
point, not a routine update.

| constant | sha256 |
| --- | --- |
| envelope template `checkpointEnvelope("{handle}", "{body}")` | d3a4691f94dc443895e49fba7cca8d064aca37a95110bc01d7985a301a0e55cf |

| golden | bytes | sha256 |
| --- | --- | --- |
| `one-leaf-digest.envelope.txt` | 1089 | a04f7fa003b03d97f178c7aa534bfe257d0071674746259eed6965b992dae059 |
| `two-leaf-rollup.envelope.txt` | 1031 | 2e23010843019398591dafc318f145e0942df112996989e07215ef9cd7f32afa |
| `empty-history.envelope.txt` | 757 | d0b9f727b860d6319b20f306f15defd07056d146f5769826d6f93d8f47400ba9 |
| `digest-saved-output-marker.envelope.txt` | 1272 | a47517756cbc6b3dfb1ef0c5e51e912cf387c967c01c6e5c5101fb591ee89f71 |

## Wording status

**D6 is pending operator approval.** The envelope wording is model-facing
prompt text adjacent to operator-owned text (`project/src/main.rs:128-153`,
`SUMMARY_INSTRUCTIONS` / `ROLLUP_INSTRUCTIONS`), so these goldens pin the
*current* constant as implemented in `plugin/projection.ts:45-61` and are
expected to change exactly once, when D6 is decided. Until then a golden diff
means the wording moved without the decision.

One change preceded it: on 2026-12-24 the tool was renamed from `acp_expand` to
`fold_expand` (task t-j9kvbkrt). The goldens differ from the earlier ones in that
name and in nothing else.

## Provenance

- `one-leaf-digest` and `digest-saved-output-marker` use a `row:<seq>` handle;
  the digest body is the daemon's (`project/src/digest.rs`, WP4b) and is pinned
  here only as the envelope's payload.
- `two-leaf-rollup` and `empty-history` go through `enveloped()`, so their
  handle is the block handle `checkpointHandle()` produces (`blk:<block>`).
- The saved-output marker is `toolOutput.truncate`'s line
  (`core/src/tool-output.ts:13-14, 69-118`); the fixture source is the same
  50 KiB tool output as `checks/fixtures/oc2-v2/make.ts` `tool-output-50k`.

## Where this check is not the production path

Recorded so a later reader never has to trust a session transcript.

1. **The production render step is imported and driven, not mirrored.**
   `enveloped()` is exported by `plugin/index.ts` and this check imports it
   and calls it directly: it wraps a summary with
   `checkpointEnvelope(checkpointHandle(entry.block), text)` unless
   `hasCheckpointEnvelope(text, checkpointHandle(entry.block))` already holds. The two summary goldens are
   rendered through a literal copy of those three lines (`shimRender`) so that
   a golden can be produced without the plugin's internals, and a separate
   assertion compares that literal with `enveloped()`'s output on the same
   entry — if the plugin's step changes or becomes a passthrough, that
   assertion fails. Nothing in this file reads `plugin/index.ts` as text.
2. **The compaction refusal is a twin.** `project/src/digest.rs` decides
   digestibility in Rust, and the Rust daemon cannot be built where this
   check runs without a container stage. The check reproduces the two
   refusal strings it cares about (`an opaque row states a kind this daemon
   cannot render`, `a row whose tool call has not finished cannot be
   digested: its output may still change`) and, when `project/src/digest.rs`
   is present, asserts both strings appear in it verbatim. A change to the
   Rust refusal wording makes that assertion fail rather than silently
   passing a stale twin.
3. **The typecheck gate is elsewhere.** This file is compiled by the
   repository's `tsconfig.json` through `checks/typecheck.ts`
   (`tsc --noEmit -p tsconfig.json`); `bun checks/envelope.ts` runs it, and
   is not itself a compile-level check.

## Not covered here

C4 also requires the envelope tokens to count in every size the daemon
reports. That is measured in the daemon (`report()`), not from the shim, and
belongs to the admission/accounting checks.
