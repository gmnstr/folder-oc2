# acp-oc2 T6: the canonical materialised-projection digest

Ticket `prl-9ca8d5` (ACP-OC2 T6), branch `feat/t6-wave2`, branch point
`5b4b286` ("Merge T4 prefactor of the projection dispatch and daemon billing/eligibility
regions"). No `acp-rust` change: `project/acp-rust.rev` stays
`3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` and `bun checks/pin.ts` reports
`pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`.

## What changed

A reply that carries a `projection` also carries `projection_digest`: a SHA-256 over a
canonical spelling of exactly those entries. Three files:

| file | change |
| --- | --- |
| `project/src/projection_digest.rs` | new module: the canonicalisation, `of(&[Value]) -> String`, `canonical_bytes(&[Value]) -> Vec<u8>`, seven unit tests |
| `project/src/main.rs` | `mod projection_digest;` at project/src/main.rs:74-76; the digest computed from `&projection` at project/src/main.rs:4245-4247 and inserted as `"projection_digest"` into the report object at project/src/main.rs:4248-4255 |
| `checks/projection-digest.ts` | new discovered check, 345 lines |
| `README.md` | the wire-protocol paragraph naming the key and the rules; a check-catalogue row |

The emission point is `Session::report` (project/src/main.rs:4195). All three of its
callers therefore state the digest and none needed an edit: `session.report()` at
project/src/main.rs:787 (commit replay), `self.report()` at project/src/main.rs:2366
(`sync_turn`), `self.report()` at project/src/main.rs:5809 (`Session::commit`).

One source of truth. The list handed to the digest is the same `Vec<serde_json::Value>`
that is moved into the reply two lines later:

```rust
let projection_name = projection_digest::of(&projection);
let mut out = serde_json::json!({
    "projection": projection,
    "projection_digest": projection_name,
    ...
```

There is no second walk over the kernel rendering, no re-derivation from `Rendered`, and
nothing is digested from `self.obligations`, the token count, or any hook array. A
projection that carries no augmentation entry digests through exactly the same code as
one that carries several; the module does not know any entry kind by name.

## Canonicalisation

The rules below are the module doc at project/src/projection_digest.rs:1-50, which is the
record of truth; this section restates them so a reader of the report need not open the
file.

Bytes hashed, in order:

1. **Frame.** The domain tag `acp-oc2/projection-digest/1`, one space, the number of
   entries in ASCII decimal, then a newline. The tag names the frame and its version, so
   a change to these rules must change the number, and a byte string built for some other
   purpose is never mistaken for one of these.
2. **Entries.** For each entry, in projection order: its canonical form, then a newline.

So the newline after each entry is the **separator**, and the count is stated rather than
implied so the frame itself says how many records the separators delimit — the byte string
is decodable by hand. No whitespace is ever added inside an entry.

Canonical form of one JSON value:

- **object** — `{`, then each member as `"name":value`, members sorted by the **UTF-8
  bytes** of their names, separated by `,`, then `}`. Two objects that spell the same
  members in a different order are one form.
- **array** — `[`, elements in their **given order** separated by `,`, then `]`. Order is
  content: a projection is a sequence, not a set.
- **string** — `"`, the value's UTF-8 bytes with three substitutions, `"`. A `"` becomes
  `\"`, a `\` becomes `\\`, and each byte below `0x20` becomes `\u00` plus two
  **lowercase** hex digits. Every other byte is copied as it stands, so non-ASCII text is
  carried as its UTF-8 and never as a `\uXXXX` escape — the encoding is
  locale-independent and byte-exact.
- **number** — the number's JSON literal text as `serde_json` holds it
  (`arbitrary_precision` keeps the spelling it was built with), copied and never
  re-formatted: `1`, `1.0` and `1e0` are three different forms.
- **`true` / `false` / `null`** — those bytes, nothing added.

Because the form is generic, a new entry kind is covered the day it is added: the digest
does not enumerate kinds and no field of any entry is outside it. That is what lets this
lane land before T5's augmentation kind exists, and what makes T5's kind covered without
T5 touching `projection_digest.rs`.

## The existing prefix hashing is untouched

`proto::PrefixDigest`, `sha2`/`sha256` usage inside `proto.rs`, `held_prefix`, and the
`"held": {"count", "digest"}` field at project/src/main.rs:2235, :2258 and :2430-2431 all
keep their behaviour and their reply shape. `project/src/proto.rs` and the `held` code
paths are not in the diff. The two digests measure different things and the check pins the
difference:

- `held.digest` names the stored rows the session already holds — `<id>\u{1f}<content>` per
  row, in order (the `R11 / C10a` comment at project/src/main.rs:2418-2420).
- `projection_digest` names what the model is shown.

A `{"kind":"message","id":…}` entry carries its host id and nothing else, so a row's text
never enters the projection. Editing a row's text therefore moves `held.digest` and leaves
`projection_digest` where it was — observed and asserted, not assumed.

## Verification

Everything ran in lane `t6` through `bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh t6
'<cmd>'` (CT104, `/mnt/vgate-scratch/lanes/t6/acp-oc2`, `CARGO_TARGET_DIR` on the scratch
volume). The vault host has no cargo/rustc/tsc, so the lane is the only place these run.

- `cd project && cargo build --offline` → `Finished \`dev\` profile [optimized + debuginfo]
  target(s)`, no errors and no warnings from this crate.
- `cargo test --offline projection_digest` → `test result: ok. 7 passed; 0 failed; 0
  ignored; 0 measured; 217 filtered out`.
- `TMPDIR="$REMOTE/tmp" cargo test --offline` (whole suite) → `test result: ok. 224 passed;
  0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 23.53s`.
- `bun checks/pin.ts` → `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`.
- `bun checks/typecheck.ts` → `ok   no @ts-ignore or @ts-expect-error in the covered files
  119 file(s) scanned`, `ok   the shim typechecks with no diagnostics tsc exit 0, 0
  diagnostic(s)`, final `PASS` (tsc 7.0.2).
- `bun checks/projection-digest.ts` → `PASS`.

### The full sweep

`checks/*.ts` run as one serialised loop in a single lane call (98 checks; `checks/daemon-args.ts`
and `checks/policy.ts` are support modules, not checks): **pass 90 / fail 8**. The new check is
one of the 90 (`PASS checks/projection-digest.ts`).

The eight reds are the four known baseline failures plus four that are the lane's environment,
each proven by re-running it alone through the same runner:

| check | verdict |
| --- | --- |
| `checks/expand-merged-handle.ts` | baseline red (`expand-merged-handle: 26 ok, 4 failed`) |
| `checks/mutants-rust.ts` | baseline red (`no daemon binary to score against`) |
| `checks/real-summary-fidelity.ts` | baseline red (needs a capture dir argument) |
| `checks/real-summary-retrieval.ts` | baseline red (needs a run-dir argument) |
| `checks/smoke.ts` | `[acp-oc2d] refusing to start: the state directory /tmp/work/acp-oc2-smoke-1546444 cannot be created: No space left on device (os error 28)` |
| `checks/soak.ts` | `ENOSPC: no space left on device, write` at `writeJsonl (reports/soak-rows.ts:268:3)` |
| `checks/worktree-watch.ts` | `ENOSPC: no space left on device, mkdtemp '/tmp/work/acp-watch-l6kLAT'` |
| `checks/tiers.ts` | timed out at 240 s under the sweep; **`PASS` on a serialised 900 s rerun** |

smoke, soak and worktree-watch each hardcode `/tmp/work` on CT104's root filesystem
(`checks/smoke.ts:157`, `checks/soak.ts:45`, `checks/worktree-watch.ts:5`), which is
`/dev/loop1 49G 47G 0 100% /`; the probe `mkdir /tmp/work/rerun-probe-t6` returns
`No space left on device` too. `checks/tiers.ts` honours `TMPDIR`, so its red was the sweep's
240 s ceiling rather than storage, and the 900 s rerun printed `PASS`. No new red survives.

### What the check asserts

`checks/projection-digest.ts` re-implements the canonicalisation independently in
TypeScript (`canonicalString`, `canonicalNumber`, `canonical`, `canonicalBytes`,
`digestOf` via `node:crypto`), then pins the daemon to that encoder — a cross-implementation
check, not a self-consistency one.

Without a daemon:

- the same projection twice gives an equal digest, 64 lowercase hex characters;
- a projection with no entries digests, and differently from one with entries;
- reordering the entries changes the digest;
- one character changed in an entry's text changes it (`CONDENSED` → `CONDENSEd`), and a
  non-ASCII character changes it too (`CONDENSEé`);
- adding an `augmentation` entry changes it, and changing that entry's text does again;
- re-spelling an object's members in reverse does **not** change it;
- a string's canonical form is pinned byte for byte: input `'a\u001fb"c\\d\n'` →
  `acp-oc2/projection-digest/1 1\n{"kind":"marker","text":"a\u001fb\"c\\d\u000a"}\n`.

Against the daemon:

- a cold `sync` of nine rows states a 64-hex digest that `digestOf(reply.projection)`
  reproduces, carrying no augmentation, and that differs from the same reply's
  `held.digest`;
- the same projection sent twice gives an equal digest, an equal entry list and an equal
  `held.digest` and `held.count` — adding the field perturbed nothing;
- a `commit` of the offered fold states a digest that matches its own entries, carries a
  summary, and differs from the cold reply's — folding moved the projection and the digest
  moved with it;
- a different session with different row text matches its own entries and differs from the
  cold session;
- the daemon is killed and restarted on the same state directory, the same rows are
  synced, and the digest equals the committed reply's from the **previous process** —
  determinism across process restarts, not merely within one process;
- a row's text is not in the projection, so a session whose rows differ only in text
  states the same `projection_digest` while `held.digest` moves.

### Exhibit digests

All printed by the passing run; reproducible by running the check.

| case | digest |
| --- | --- |
| base projection: `message msg_a`, `summary CONDENSED` over `msg_b`,`msg_c`, `message msg_d` | `0239ffd5fccc13a27fa1a4f8e3e333dcafc8f1937b5a4dab18fa45a8fd774cba` |
| same projection, empty entry list | `123355577837845345d51307b3f4c286b8cfa1bc7d889d7a9bfb71a757525a4b` |
| same entries, reordered | `8afa323f1a94afaa7ee8898c23136cf1c16841768c884468e7f2467dc483427e` |
| one `augmentation` entry added (`at:"msg_a"`, `text:"guide"`) | `7300da47acb1ccad0a4088699a016af4de05127a8894137ec262282ffbca7f84` |
| that augmentation's text `guide` → `guidf` | `c22897959966638b3213a19161f2a2a35e54a5411b22ab3b48ffb8b7653f0858` |
| daemon cold `sync` of `rows(9)` | `ed3f947af9e4334e9872f9235223465d88381bfc47602ace3eac7119af076a2c` |
| daemon `commit` of `SUMMARY-ONE`, and the restarted process's replay | `8c624177fc476d327ae19fa241910ccc8f083ec0b1ea3c120751841f0127d932` |
| the same rows' `held.digest` before and after editing their text | `7fe808607626247ba63eee2909094487755bef047ad2b4dc78bc6d55413c8fe7` → `44f9ad6615d6e540fa0fe991bc82c2f33ba66dd499fb023c86ca326c9efea0b3` |

The last row is the dividing line: the projection digest is identical across those two
sessions (`ed3f947a…`), the held prefix digest is not.

## Acceptance

- **Identical materialised projections produce identical digests; any change in order,
  content or augmentation changes the digest.** Met: seven unit tests and the pure cases
  of the check.
- **Sync and commit replies expose the materialised-projection digest without changing
  existing history-row prefix hashing behaviour.** Met: one emission point in
  `report()` reaches sync, commit and the commit-replay reply; `proto.rs` is untouched;
  the check asserts the `held` digest is equal across the added field and moves
  independently when rows' text changes.
- **Determinism and prefix-equality checks pass.** Met: `checks/projection-digest.ts`
  PASS, including the two-process case.

## Deviations and residual risks

- **Lane blocker, orchestration defect now fixed.** The first lane runs failed before
  executing anything because CT104's root filesystem was full: `pct push 104` left a
  0-byte tarball and the extractor died with `gzip: stdin: unexpected end of file` /
  `tar: Child returned status 1` / `tar: Error is not recoverable: exiting now`, at
  `/dev/loop1 49G 47G 0 100% /` with 25G of stale tarballs under CT104's `/tmp`. Reported
  to main rather than reclaimed (removing them is an operator decision). The lane runner
  was then fixed to stage through `$REMOTE` on the scratch volume. Every number above
  came from the fixed standard runner.
- **`cargo test --offline` needs `TMPDIR` on the scratch volume** in the lane, because the
  container's `std::env::temp_dir()` is the full root fs and 97 tests fail with
  `scratch directory: Os { code: 28, kind: StorageFull, message: "No space left on
  device" }`. Lane-environment fact, not a property of this change; recorded so the next
  lane does not read it as a regression.
- **`held` and `projection_digest` can disagree on row text by design**, stated above.
  A reader who expects `projection_digest` to witness stored bytes would be wrong; the
  README paragraph says so.
- **Lane concurrency is a footgun.** `lane-run.sh` does `rm -rf "$REMOTE/acp-oc2"` before
  extracting, so a second call in the same lane deletes the tree under a running check and
  produces phantom reds (`Module not found "checks/…"`). Every number above comes from
  serialised calls; the sweep itself is one call, and each isolated rerun waited for the
  previous one to exit.
- Not done, deliberately: no augmentation entry kind (T5's), no change to
  `plugin/projection.ts`, and no comparison of the digest by the daemon — the digest is a
  statement for two readers, not a control.
