# acp-oc2 T5: the augmentation entry — a caller's text beside the transcript

Ticket `prl-3173a2` (ACP-OC2 T5), branch `feat/t5-wave2`, branch point `master`
`21e6755`. No `acp-rust` change: `project/acp-rust.rev` stays
`3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` and `bun checks/pin.ts` reports
`pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`.

The feature itself landed as the WIP checkpoint `dc98d03`; this session adds the
check, repairs the fold-account arithmetic the check exposed, corrects a stale
comment, and records the verification below.

## What changed

| file | change |
| --- | --- |
| `project/src/main.rs` | `fn augmentation_of(stated: &Value) -> Result<Vec<Augmentation>, Failure>` (project/src/main.rs:669) validates a whole set; `struct Augmentation { slot: u32, text: String }` (project/src/main.rs:1450-1462); `Session.augmentation` (project/src/main.rs:1464-1467); the sync handler reads the field (project/src/main.rs:764-773); `projection_entries` emits the entries at the head (project/src/main.rs:4796-4808); `augmentation_tokens` (project/src/main.rs:8024) and `turn_tokens` (project/src/main.rs:8038) add their price to the reported total at both call sites (`project/src/main.rs:4683`, `:6497`); the digest is taken after the entries are composed (project/src/main.rs:4694) |
| `plugin/projection.ts` | `placeAugmentation` (plugin/projection.ts:365-407), the `case "augmentation":` arm of `placeEntry` (plugin/projection.ts:433-435), and a corrected comment at plugin/projection.ts:395-398 — it now says that the envelope is *not* what neutralises the text and that `neutraliseDelimiters` is applied once, as the text is placed. The code did not change |
| `plugin/index.ts` | `removedRowsOf` counts the entries placed *beside* rows (`guidance` and `augmentation`) instead of only the guides, and is exported so a check can drive it (plugin/index.ts:1460-1468) |
| `checks/augmentation.ts` | new check, 36 named claims; drives the real daemon through `daemon-args.ts` and the plugin's own `applyProjection`/`enveloped`/`removedRowsOf` |
| `reports/2026-11-30-acp-oc2-augmentation-entry.md` | this report |

## The absent-versus-present rule, in plain words

A `sync` that carries `augmentation` means *this is the session's whole set now*:
the daemon replaces what it held, and `[]` is a set with nothing in it, so it
clears. A `sync` that omits the key — or states `null` — means *I am not talking
about augmentation this turn*: the session keeps whatever set it already had,
including a set an earlier `[]` cleared. Present-and-empty and absent are
therefore different statements, and the check proves the daemon tells them apart
rather than collapsing both onto "no entries".

## keep/drop identity is structural, not promised

Augmentation never reaches the `kept` channel. `projection_entries` builds the
augmentation entries first and then lets the rendered rows fill `kept`
(project/src/main.rs:4796-4808); `keep_drop` is computed from `kept` alone
(project/src/main.rs:4904). There is no code path by which an augmentation entry
could enter, leave or reorder either list, so the byte-identity the check observes
is a consequence of the shape of the code rather than an invariant re-asserted on
each reply. The check still compares the bytes, because a future edit could route
the entries through the rendered rows and the comparison would then be the thing
that notices.

## The check, assertion by assertion

`checks/augmentation.ts` spawns `project/target/debug/acp-oc2d` with
`daemonArgv(dir, [], policyFile())` (EAGER fold thresholds, so a 9-row fixture of
~2 000 tokens under a 1 000-token window reaches the fold band), speaks the
line-delimited protocol, and prints one `ok`/`FAIL` line per claim. It exits
non-zero on any failure.

| claim | what it proves |
| --- | --- |
| `baseline sync is ok` | the fixture's first turn is accepted, so later failures are not a broken fixture |
| `baseline keeps every row and has dropped none yet` | the clean state really is (all rows, none); nothing folded yet |
| `(a) sync states a set` | a well-formed set is accepted |
| `(a) augmentation entries stand at the head, before the first row` | the two entries occupy `projection[0..2]` and the first `message` entry is at index 2 |
| `(a) the daemon orders the set by slot, not by the order it arrived in` | a set sent as slots 2, 0, 1 comes back FIRST, SECOND, THIRD — the wire's order is the slot order |
| `(b) keep is byte-identical with augmentation present` | `JSON.stringify(keep)` equals the no-augmentation baseline exactly |
| `(b) drop is byte-identical with augmentation present` | the same for `drop` |
| `(b) the projection places the entries as messages ahead of every host row` | `applyProjection` yields `hosts.length + 2` messages, the entries first and the host rows after in their original order, so the entries are laid out at the head rather than beside a row |
| `(c) reported tokens rise by exactly Σ ceil(chars/4) over the entries` | `tokens === baseline + Σ ceil(code points/4)` per entry (2088 = 2085 + 3: ALPHA 5 chars → 2, BETA 4 chars → 1), matching `CharsPerToken::tokens` |
| `(g) re-sending the same set does not accumulate` | the same two entries come back as two, with the same token total — present is replace, not append |
| `(f) an absent field keeps the session's set` | a sync with no key still carries the two entries |
| `(f) \`null\` behaves like absent` | `"augmentation": null` also keeps the two entries |
| `(f) \`[]\` clears the set` | an explicit empty array drops to zero entries and back to the baseline token count |
| `(f) after \`[]\`, an absent field keeps the cleared set — Some([]) is not absent` | a later sync with no key still reports zero entries, so the daemon stored "empty" rather than "unset"; this is the discriminator the rule depends on |
| `(e) a checkpoint frame in augmentation text is neutralised at render` | text containing `<conversation-checkpoint block="7">` renders with a U+200B after `<`; removing the U+200B restores the original byte for byte and no live frame pattern remains |
| `(d) non-array / non-object entry / wrong kind / extra key / non-integer slot / negative slot / blank text is refused with code "augmentation"` (seven claims) | each malformed shape is refused whole, `ok:false`, `error.code === "augmentation"`, with the specific detail ("is not an array", "is not an object", "names kind", "carries 4 keys", "states no slot" twice, "is blank") |
| `(d) every refusal left the session's set exactly as it was` | after seven refusals the entries, tokens, keep and drop equal the pre-refusal sync — fail-closed means the last good set survives |
| `(h) a fold_token sync keeps augmentation, keep/drop and tokens as they were` | a sync carrying an unknown `fold_token` returns `reconciliation.applied === false` with a projection, keep, drop, tokens and digest byte-identical to the previous turn |
| `(i) the projection digest moves when augmentation text moves` | ALPHA and OMEGA digests differ |
| `(i) the digest returns to the no-augmentation value after []` | both the first clear and a later clear hash to the baseline digest `7fd909f8…` |
| `(i) the digest covers the entries: a set and no set do not share one` | a set's digest differs from the no-set digest, so the frame includes augmentation rather than ignoring it |
| `(b) the fixture reaches the fold band and the daemon proposes a fold` | the 9-row history does propose a fold under the EAGER policy, so the next claims run on a genuinely changed projection |
| `(b) the proposed fold commits` | the commit is applied |
| `(b) after a fold, keep/drop are byte-identical with and without augmentation` | the comparison repeated at `keep ["msg_008","msg_009"]`, `drop ["msg_001"…"msg_007"]` — the split is not (all, none), so a charge to either side would show |
| `(b) the folded state has rows on the dropped side, so the comparison is real` | both sides are non-empty; without this the previous comparison could pass on a degenerate split |
| `(b) the projection names exactly the kept rows, with augmentation beside them` | the `message` entries' ids equal `keep`, and exactly one augmentation entry is present |
| `(b) clearing after the fold leaves keep/drop exactly as they were` | `[]` after a fold does not disturb the split |
| `(j) augmentation is not counted as a row the fold removed` | with 12 host rows, 8 still named and one augmentation entry, `removedRowsOf` reports 4 — the number the fold removed, not 3 |
| `(j) a projection carrying none is unchanged by the correction` | the same fixture with no augmentation also reports 4, so the correction did not change the no-augmentation case |
| `(j) covers still answers the account when augmentation is beside it` | on the live path a summary's `covers` answers 4 with and without augmentation beside it |

The `(j)` arithmetic, because it is the one place the WIP commit was wrong:
`probe = applyProjection(messages, bare)` places the named rows plus the guides
plus the augmentation entries, so `messages.length - probe.length` is the removed
count minus the guide count *and* minus the augmentation count. The predecessor
added back only the guides (a `projection`↔`bare` delta, which is zero for
augmentation because it appears on both sides), so an augmentation entry was
charged to the fold account: 12 − 9 + 0 = 3 where the fold removed 4. The repair
adds the counts in `bare`:

```ts
const beside = bare.filter((entry) => entry.kind === "guidance" || entry.kind === "augmentation").length
return coveredRowsOf(projection) || messages.length - probe.length + beside
```

This branch only runs when no enveloped entry carries `covers`, which a committing
fold always does, so it is defensive rather than the live path — the third `(j)`
claim covers the live path separately.

## Verification

Run in CT104 through `lane-run.sh t5`, one serialised call, from the worktree
root unless stated. Every exit code is the command's own, captured from a
redirection rather than a pipe.

| command | exit | result |
| --- | --- | --- |
| `cd project && cargo build --offline` | 0 | `Finished dev profile [optimized + debuginfo] target(s) in 0.01s` |
| `cd project && cargo test --offline` | 0 | `test result: ok. 224 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 22.48s` |
| `bun checks/typecheck.ts` | 0 | `PASS` (tsc 7.0.2) |
| `bun checks/pin.ts` | 0 | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `bun checks/augmentation.ts` | 0 | `PASS`, 36 claims |
| `bun checks/projection-digest.ts` | 0 | `PASS` |
| `bun checks/review_pinned_anchor.ts` | 0 | `PASS 18 claims` |

Nothing was red before this change: the WIP commit built and its Rust suite
passed; the only reds in the first run of the new check were the two assertions
the feature had not yet earned — `(j)` (the arithmetic above, red on `dc98d03`)
and the old baseline split claim (a fixture defect in the check itself, not in the
daemon: keep/drop follows `kept`, so a split needs a committed fold, which the
fold block now performs).

## What this does not decide

- **Slot semantics beyond ordering.** The daemon sorts the set by slot before it
  writes the array (a stable sort, so entries sharing a slot keep their arrival
  order). The plugin reads the order it arrived in rather than re-sorting,
  refuses only a slot that is not a non-negative integer, and treats entries
  sharing a slot as legal. Nothing here decides whether two entries *should*
  share a slot; the ordering is all the slot is used for.
- **Where the augmentation sits relative to a nonzero `at`.** The plugin pins
  `at: 0`, so an entry is placed at the head of the projection. That the daemon
  emits augmentation ahead of everything is its choice, not a wire requirement
  the plugin enforces.
- **Whether augmentation should be billed at all.** The change bills it
  (`turn_tokens` adds `augmentation_tokens`), matching the kernel's estimate, but
  the policy question — should a caller's framing count against the window it is
  trying to keep small — is a product decision this ticket records rather than
  settles.
- **Cross-turn durability.** The set lives on `Session`, so it survives as long
  as the daemon's session does. Nothing here says what a restart, or a
  `rows_base` resync, should do with it beyond keeping it.
- **The `held`/`projection_digest` distinction.** As recorded for T6, the digest
  covers the projection's text, not stored bytes; augmentation text is inside the
  frame but a reader expecting the digest to witness row storage would still be
  wrong.
- **`removedRowsOf`'s fallback on the live path.** The corrected branch is
  defensive; the check proves its arithmetic directly rather than through a
  daemon reply that omits `covers`.
