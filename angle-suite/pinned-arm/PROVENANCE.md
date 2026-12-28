# Pinned-arm frozen copy provenance

Created (UTC): 2026-12-25
Frozen directory: `angle-suite/pinned-arm/`
Purpose: a frozen pinned v0.1.0 plugin + daemon pair for Folder Angle Suite live runs, independent of the dirty working tree.

## Source commits

| Component | Repository | Commit | Remote tag |
| --- | --- | --- | --- |
| Client plugin | folder-oc2 | `3a5414cf6333a7b14f849cd6aac43aa80479bd13` | `v0.1.0` |
| Folder kernel | folder | `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d` | `v0.1.0` |

`project/folder.rev` in the pinned folder-oc2 checkout contains `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d`.
Pinned commit objects were fetched via HTTPS; no refs, tags, or branches were moved and nothing was pushed.

## Plugin tree

- Source: `git -C /mnt/vault/workspaces/folder-oc2-angle archive --format=tar 3a5414cf6333a7b14f849cd6aac43aa80479bd13:plugin`.
- This is the committed pinned tree, not the dirty worktree (at freeze time the worktree's `plugin/index.ts` had sha256 `5870cb8ff99b6b978d252de74904c88d8129c233344d580934f9d0ae70f0c3f3`; it was not copied).
- Verification: the 13-file list matches `git ls-tree -r --name-only 3a5414cf6333a7b14f849cd6aac43aa80479bd13 plugin`; every file is byte-identical to `git show <pin>:<path>`; tree diff is empty (0 mismatches, 0 missing, 0 extra).

### Per-file hashes (`plugin/`)

| Bytes | SHA-256 | Path |
| ---: | --- | --- |
| 49010 | `c1243a9e123e43e930058d71bb8e38ea545e2b87da6a4ad1d774c39c4fdfbdc7` | `plugin/admission.ts` |
| 1550 | `8d0fd686771aa13c50bedab105feffea0bb6d20ffff6f508c6b866b9e954e579` | `plugin/checkpoint-text.ts` |
| 10880 | `2621ffe82a190d50f21030be35862d0c647e6a16c5e69618d1e86978e11a37cc` | `plugin/checkpoint.ts` |
| 12301 | `425c86db00641fc530d3bbb4db04e69cdaa4c93756ab47c44f17917897b0ec66` | `plugin/events.ts` |
| 13485 | `00b8a2aee2527438477e88bcb7770adf8f6c4aeca12baccdbe51d05965d25819` | `plugin/handoff.ts` |
| 266524 | `8d7e1d4c12a4f9bac18f2d25ebf626f026dc5cfce56015fa7f01b910c1cf0fe6` | `plugin/index.ts` |
| 11917 | `b80792e03ee6507f69d313ec0711fbbbcc7ad915b3b5ce678b2d22a0f046ce78` | `plugin/ledger-fold.ts` |
| 14701 | `55ec4283119c72fdec824e7e1d1daef2670f673a2ce9b2fd0f8daf1727fc7ae1` | `plugin/notice.ts` |
| 1010 | `6634e193d64f45f2faa8f3d068be632f40ea8aafdfc1f3655dbc9d9e0489b7c5` | `plugin/opencode-plugin.d.ts` |
| 34710 | `29667204bfbe269f491eeeaad11fc636af3d40db099e806f779b26e4a7f98f75` | `plugin/projection.ts` |
| 27338 | `0fb0799778f207dd45f08c90d8c0bcce3c58634bd06cec0c65427ea60ec77f29` | `plugin/retrieval.ts` |
| 19644 | `24d51b06a42abf31d54cd4fe9c20cea99acb4f2bbbbef2f1ef2e6333ded6b11f` | `plugin/settings.ts` |
| 2885 | `b54383fb62634fc904a9d7f69abdc76d1b65b12ffad52f59b25601017a7286bd` | `plugin/tool-call-watch.ts` |

## Daemon binary (`daemon/folder-oc2d`)

| Bytes | Mode | SHA-256 | Path |
| ---: | --- | --- | --- |
| 2647512 | 0755 | `8d307e52c332218d743286750b395d8d015f22db5d3cbc57059d1ecae866c3c5` | `daemon/folder-oc2d` |

### Build evidence

- Host: `ct104` (hostname `h1-runner`), user `gemini`.
- Built at: `2026-12-25T22:21:22Z` in fresh build root `/home/gemini/pinned-arm-build-20261225T222030Z`.
- Clean checkouts:
  - `/home/gemini/pinned-arm-build-20261225T222030Z/src/folder-oc2`: HEAD `3a5414cf6333a7b14f849cd6aac43aa80479bd13`, `git status --porcelain --untracked-files=no` empty; `project/folder.rev` = `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d`.
  - sibling `/home/gemini/pinned-arm-build-20261225T222030Z/src/folder`: HEAD `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d`, `git status --porcelain --untracked-files=no` empty.
- Toolchain (on `ct104`, `PATH=/home/gemini/cargo/bin:...`): `cargo 1.100.1 (3acc79c0c 2026-11-05)`, `rustc 1.100.1 (20ddd0171 2026-11-25)`, `git version 2.39.5`.
- Build command: `cd src/folder-oc2/project && cargo build --release --locked --offline`.
- Build log: `Finished release profile [optimized] target(s) in 19.91s`; source worktree status clean after build (build output is gitignored under `project/target/`).

### Runtime probes

- `folder-oc2d --help`: exit `2`, stdout empty, stderr `[folder-oc2d] refusing to start: unknown option --help`.
- `folder-oc2d --version`: exit `2`, stdout empty, stderr `[folder-oc2d] refusing to start: unknown option --version`.
- No `--help`/`--version` is supported; no other runtime probe was run.

### Prior existing artifact comparison

An existing daemon binary at `/home/gemini/angle-runtime-20261225T154613Z/src/folder-oc2/project/target/release/folder-oc2d` has sha256 `8fd5f717a8d07506b80fa7633a12063fa036edccefd0986e6c3106ded08edda1` and size 2647368. It is not byte-identical to the fresh build (fresh sha256 `8d307e52...`, size 2647512; 144-byte size difference; cause not investigated, likely build-root path embedded). The fresh build was used; the prior artifact was not copied.

## Added package files (`tools/`, `project/`, `protocol/`)

The frozen `plugin/` directory imports `../tools/{checkpoint-signal,auto-compress,ledger-store,ledger-adapter,ledger-replacement}`
at runtime and `plugin/settings.ts` resolves the shipped profile through
`new URL("../", import.meta.url)` to `project/profiles/bili.json` (and
`project/settings-v3.json` for the `pressure` profile). The whole `tools/**` tree,
both project settings/profile files and `protocol/**` were copied at the same
relative paths as the plugin (package root `angle-suite/pinned-arm/`) from clean
commit `3a5414cf6333a7b14f849cd6aac43aa80479bd13` (`git show <pin>:<path>`).

- Verification: all 32 package files (13 `plugin/**` above + these 19) match
  `git show 3a5414cf6333a7b14f849cd6aac43aa80479bd13:<path>` byte-for-byte,
  mismatches=0, symlinks=0 (log: `/tmp/work/frozen-package-proof-20261225T224013Z/byte-identity.log`).
- `daemon/` and this `PROVENANCE.md` are not part of the package digest set.

| Bytes | SHA-256 | Path |
| ---: | --- | --- |
| 15792 | `83bf48f04a175e5b401a6c4bbdec671a3504c8cad1954355303ad2f31bdb2664` | `tools/auto-compress.ts` |
| 13323 | `c0bd9d77a878ede7556227fd3880bc0c1b6ad721cc5bfd972afb58780542e607` | `tools/bench/live-adherence.ts` |
| 3935 | `c113414db5aa2b33e09677dba28cad3f33decac75dc17f1498a58981b01ab945` | `tools/bench/sync-p95.ts` |
| 10957 | `8ba4ecb92501d58b446e0e844094f70476f3c5b0d7677174666fb966398c6116` | `tools/checkpoint-signal.ts` |
| 37333 | `038d6d8a7c2f1e3cea5db9f57413129382a15d76ffc3f46f6fc1fc7d5197e25b` | `tools/e2e/run.ts` |
| 3980 | `3445ce3bdf643862e54514846b75f50a2227160581245c30df2758240e61d358` | `tools/envelope-text.ts` |
| 22054 | `91ba8abcc3e0859ee575d1b5c68eba9a59502d252a3c7e3ae4fb5af70440eb96` | `tools/ledger-adapter.ts` |
| 8056 | `d970c53f312a514dbf0157a752c11decf36fa6365bd0a335fd8000dba28b1fdf` | `tools/ledger-replacement.ts` |
| 8978 | `be07ce82ab42c69088779e6a5bb7413d0bce2284e44c9a0b2f3cdc512f924316` | `tools/ledger-store.ts` |
| 2806 | `ae5448e27cf522a18adc66ab051927ba125956f48bb11dfb0a63936c6cf958d6` | `tools/wire-capture/bytes.ts` |
| 1350 | `7e2018e3de29f1fa3f722f4dd05ce3581579e9bb2c8a916a11c9161a0f100b2b` | `tools/wire-capture/clock.ts` |
| 13743 | `0e009711d6ca95a783a2955a3b7cf68667ab6bc4140a0008e1288fb5425e4d89` | `tools/wire-capture/live-probe.ts` |
| 22095 | `20a39e8f77ef999236479007686c3d7b4d0b59e347e60bebbf6b1ede652493c5` | `tools/wire-capture/probes.ts` |
| 11109 | `901982322a2fc6cb49eff69dfc416a5eb32370c9bf3a6067bed181e6e62267a2` | `tools/wire-capture/proxy.ts` |
| 14258 | `ce49d83836a90e3855fe67f706533c9eba714cad68b72748cb033b581fea824c` | `tools/wire-capture/stub-upstream.ts` |
| 8606 | `a64384b20667b062579fb14a18ae8993958a59cbbe406e35454c09e1f239ec1b` | `tools/wire-capture/usage.ts` |
| 1878 | `434bd08d8e38010ad1efe45b34cd1db12efca2f2dd4e1579bc7128fb583366ab` | `project/profiles/bili.json` |
| 1865 | `45187b9ab89f9f0aa3ecedd195acd9a2ccd9d42f9cfabc69e25b0330c1781fd6` | `project/settings-v3.json` |
| 682 | `5876cf1488c87ad1954f38a089cbe8ffa126d65b882687c4fc4d789697abf517` | `protocol/checkpoint-envelope.txt` |

## Whole-package digest (`folderPackageTree`)

Definition (also implemented in `angle-suite/live/src/runner.ts` `hashFolderPackage`):
for the folder arm's plugin path, take the package root = parent directory of the
plugin directory (here `angle-suite/pinned-arm/`) and hash every regular file under
it with sorted UTF-8 manifest lines `<relative-posix-path>:<file-sha256>\n`,
then SHA-256 the manifest. The include set is the same logical relative set for
the pinned arm and the fixed worktree arm: `plugin/**` (the configured plugin
directory, named `plugin/` in both arms), `tools/**`, `project/settings-v3.json`,
`project/profiles/**`, and `protocol/**` if present. `daemon/**`, `PROVENANCE.md`,
`project/target/**` and build output are excluded (daemon digest is recorded
separately in the table above).

Expected pinned package digest (folderPackageTree): `452255757f29956e1c2a816ee5a5e4e0a8f061382c3e65b52e2ea066b28aa52d`

Reconciled 2026-12-28: the 2026-12-28 live run recorded `folderPackageTree`
`12dfaffd3a00132ab1a5a65d518f3a0d9f75b620352840586773fb7b0ea9d0e4` — that was the
then-worktree plugin, not this frozen tree; the digest above still matches this
tree byte for byte. The runner now also anchors both digests against in-repo
constants (`PINNED_FOLDER_PACKAGE_DIGEST`, `PINNED_FOLDER_DAEMON_SHA256` in
`angle-suite/live/src/runner.ts`; daemon `8d307e52c332218d743286750b395d8d015f22db5d3cbc57059d1ecae866c3c5`),
so this file no longer attests itself.

## Clean-location proof (no worktree present)

- Proof root: `/tmp/work/frozen-package-proof-20261225T224013Z/`
  (`import-profile.log`, `standin-folder.log`, `standin-folder.raw.json`,
  `standin-folder.plugin-events.jsonl`, `standin-folder.server.log`,
  `standin-folder.report.md`, `byte-identity.log`, `package-digest.log`).
- Isolated copy: `/tmp/work/frozen-clean-20261225T224013Z/package` (copy of
  `pinned-arm/`; no `plugin/`, `tools/`, `project/` or worktree sibling beside it).
- Import: `bun import_profile.ts .../package` using only the host `@opencode/plugin`
  stub from the test harness imported `package/plugin/index.ts` successfully,
  export count 35 (`IMPORT_OK`, exit 0).
- Shipped profile: `profileFile("bili")` resolved to
  `/tmp/work/frozen-clean-20261225T224013Z/package/project/profiles/bili.json`
  (inside package), `readSettings` returned version 3 with
  `fold_range_tokens=20000`, `fold_keep_tail_tokens=8000`,
  `fold_target_tokens=2000`, `fold_output_floor_tokens=12000`,
  `protected_recent_tokens=20000`, `nudge_growth_tokens=8000`,
  `min_growth_floor=8000`, `min_growth_ratio=0.45`, `tier_mass_share=0.35`,
  `summary_max_tokens=4000`, `summariser_input_tokens=200000`,
  `max_folds_per_turn=8`, `detached_folds=1`, `auto_compression=0`,
  `turn_work_budget_ms=90000`, `summariser_timeout_ms=120000`,
  `daemon_request_timeout_ms=120000`.
- Stand-in folder turn: `angle-suite/bin/offline.ts --mode scripted` with the
  frozen clean `package/plugin` and `package/daemon/folder-oc2d`, local loopback
  stub provider (zero paid requests), task `needle`, folder arm only. Ports
  18787/18431/18432 were free at preflight; no leftover daemon process after the
  run. Terminal result: `status="ok"`, `source="measured"`, `reason=null`,
  `requests=17`, `folds=4`, `toolCalls=10`, `managerEvents=36`, `errors=[]`
  (`standin-folder.raw.json`). Log: `/tmp/work/frozen-package-proof-20261225T224013Z/standin-folder.log`.

## Live-runner wiring for this frozen copy

Use the live runner flags to select the frozen pair (do not change defaults):

- `--folder-plugin /mnt/vault/workspaces/folder-oc2-angle/angle-suite/pinned-arm/plugin`
- `--folder-daemon /mnt/vault/workspaces/folder-oc2-angle/angle-suite/pinned-arm/daemon/folder-oc2d`

Runtime hashes are recorded per run in `runs/<run_id>/raw.json` under
`configSummary.runtime_hashes` and at the top level in `meta.json` under
`runtime_hashes`, in both fake and live modes, as real non-null sha256 values for
the configured paths (`opencode`, `folderPlugin`, `folderPluginTree`,
`folderPackageTree`, `folderDaemon`, `biliPlugin`, `biliDist`). `folderPlugin`
remains the plugin `index.ts`/`index.js` digest; `folderPluginTree` is the full
plugin-directory digest; `folderPackageTree` is the whole-package digest defined
above. The stale statements that top-level `meta.json` lacked `runtime_hashes`
and fake runs recorded `null` described the gap fixed by commit `aaa6ebfb`;
`folderPackageTree` is added by this slice. A runtime-manifest entry with
`role: "folderPackageTree"` at the folder-plugin destination is compared
fail-closed on mismatch; absence of a matching entry is record-only.

Daemon provenance gate: when the configured folder daemon path lies under a
`pinned-arm/daemon/` directory (including a scratch copy of `pinned-arm/`), the
runner refuses to start in both fake and live modes unless the daemon file's
sha256 equals the daemon row in that pinned-arm's `PROVENANCE.md` (expected for
this frozen copy: `8d307e52c332218d743286750b395d8d015f22db5d3cbc57059d1ecae866c3c5`).
A missing sha-matching row, missing/unparseable `PROVENANCE.md`, or missing
daemon file also refuses before any run starts; no runtime-manifest entry is
required for this check.
