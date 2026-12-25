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

## Live-runner wiring for this frozen copy

Use the live runner flags to select the frozen pair (do not change defaults):

- `--folder-plugin /mnt/vault/workspaces/folder-oc2-angle/angle-suite/pinned-arm/plugin`
- `--folder-daemon /mnt/vault/workspaces/folder-oc2-angle/angle-suite/pinned-arm/daemon/folder-oc2d`

The runner records hashes per live run in `runs/<run_id>/raw.json` under `configSummary.runtime_hashes` (`opencode`, `folderPlugin`, `folderDaemon`, `biliPlugin`, `biliDist`). The folder-plugin directory digest is `plugin/index.ts` only. The top-level `meta.json` does not currently include a `runtime_hashes` field (README gap), and fake-mode runs set `configSummary.runtime_hashes` to `null`; see the task report for the precise follow-up gap.
