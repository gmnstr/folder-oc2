# folder-oc2

[folder](https://github.com/gmnstr/folder) is a transactional context kernel. folder-oc2 is its working OpenCode 2 client.

folder-oc2 keeps long OpenCode 2 sessions inside the model's window. It has two parts: a Rust daemon, `folder-oc2d`, that owns each session's context state, and a thin TypeScript plugin that OpenCode loads. The daemon decides what to fold, what to keep and what a summary means. The plugin forwards each request, applies the answer, and steps aside when the daemon is not available.


## Status

**Experimental / pre-1.0, verification-first.**

- Version 0.1.0, the first public release.
- OpenCode 2 only. Tested with OpenCode 2.5.1.
- Not packaged yet. You build it from two git checkouts placed side by side (see Install).
- Known limits are listed below, and in more detail in [docs/internals.md](docs/internals.md#known-limits).

## How it works

- The plugin sends the session's rows to the daemon with each request, as one JSON line.
- The daemon decides whether a fold is due and which rows it covers. If one is due, it asks the plugin to have the model write a summary.
- The plugin makes that model call and sends the text back. The daemon checks it, records it in a journal, and answers with the projection: the request the model should see, with summaries rendered first in one leading, append-ordered zone ahead of the unfolded rows kept verbatim.
- The original rows stay in the store. `fold_expand` reads them back, `fold_search` finds where earlier material was condensed, and `fold_ledger` reads the decision ledger.
- If the daemon cannot be reached, the plugin leaves the request as OpenCode built it, unless that request is over budget. Then it is refused, not sent.

Summaries are written in the background ("detached") in the `default` profile: a turn that fits is not held up; a turn that does not fit waits up to `waitLimitMs` and then goes out, with long tool results shortened when it needs the room. Search has a scope behind summaries, and expand accepts a row range.

The wire protocol is in [docs/protocol.md](docs/protocol.md).

## Requirements

- OpenCode 2 (tested with 2.5.1).
- A stable Rust toolchain with `cargo`, to build the daemon.
- `git`, and two checkouts side by side: this repository and [folder](https://github.com/gmnstr/folder).
- [Bun](https://bun.sh), to run the checks in `checks/`. The plugin itself has no npm dependencies.
- A `tsc` on `PATH` (or `TSC=/path/to/tsc`), for `checks/typecheck.ts`.

## Install

Use the installer in the repository root:

```sh
./install.sh --help
./install.sh --dry-run --prefix ~/.local/share/folder-oc2 --config ~/.config/opencode/opencode.json
./install.sh --prefix ~/.local/share/folder-oc2 --config ~/.config/opencode/opencode.json --state-dir ~/.local/share/folder-oc2/state
```

The installer checks that `package.json` and `project/Cargo.toml` agree on the version, verifies the kernel pin in `project/folder.rev` (an exact-revision, tracked-clean checkout, unless `--allow-dirty` is passed; see `--fetch` in `--help` for an isolated clone at the pinned revision), and packages a release under `<prefix>/releases/<version>-<revision>/` with the same relative layout as this repository: `app/plugin/`, `app/tools/`, `app/package.json`, `app/project/profiles/default.json`, `app/project/settings-v3.json`, plus `bin/folder-oc2d` and a `manifest.json` recording the binary hash, target, revisions and whether the kernel was verified for this build. It then points your config's `plugins` entry at `<release>/app/plugin` with `backend` set to the packaged binary, creates the state directory with mode `0700`, and backs up the previous config as `<config>.bak-install-<timestamp>`. Existing release directories are never overwritten. Useful flags: `--binary <path>` (package a prebuilt daemon), `--profile default|pressure`, `--handoff on|off|view`, `--wait-limit-ms <n>`, `--replace-plugin <name>` (replace one matching entry, refusing ambiguous matches), `--dry-run`, `--rollback`, and `--uninstall` (state is kept unless `--purge-state` is passed). The default profile sets `fold_range_tokens` to 20000. Restart your OpenCode host afterwards to load the plugin; the installer never restarts or kills anything. Run `./install.sh --help` for the full list.

Manual build, without the installer: clone both repositories side by side, check out the kernel revision this release was verified against, then build:

```sh
git clone https://github.com/gmnstr/folder.git
git clone https://github.com/gmnstr/folder-oc2.git
cd folder-oc2
git -C ../folder checkout "$(cat project/folder.rev)"
bun checks/pin.ts --link
(cd project && cargo build --release)
```

The build writes the daemon to `project/target/release/folder-oc2d` (the installer packages this file when it exists). The build refuses to run if `../folder` is missing, is at another commit, or has tracked changes, so the daemon always matches the pinned kernel.

## Wiring it into OpenCode 2

The installer adds this entry to your OpenCode 2 configuration for you (with `--replace-plugin <name>` to replace an existing entry instead). Written by hand, with the absolute paths from your install:

```jsonc
{
  "plugins": [
    {
      "package": "<prefix>/releases/<version>-<revision>/app/plugin",
      "options": {
        "backend": "<prefix>/releases/<version>-<revision>/bin/folder-oc2d",
        "stateDir": "<prefix>/state",
        "nativeCompaction": "off"
      }
    }
  ]
}
```

The plugin's `id` is `folder-oc2`.

| option | default | meaning |
|---|---|---|
| `backend` | `folder-oc2d` | the daemon binary |
| `stateDir` | `.folder-oc2` under the project directory | journals, locks and lineage files |
| `contextLimit` | read from the model list | the model's window, when it cannot be read |
| `waitLimitMs` | `8000` | the most milliseconds a turn waits for a summary. `0` turns the wait limit and the second summary call off. See [docs/settings.md](docs/settings.md#the-wait-limit) |
| `waitLimitAnswerTokens` | `4096` | the answer room a request sent at the wait limit aims for; `0` aims for the floor only. A change needs an OpenCode restart, not a rebuild. See [docs/settings.md](docs/settings.md#the-wait-limit) |
| `nativeCompaction` | not set | must be `"off"`. The plugin declines to manage a session while OpenCode's own compaction is on |
| `handoff` | `"off"` | experimental cache-reuse mode (`"off"`, `"view"`, or `"on"`). See [docs/settings.md](docs/settings.md#handoff) |
| `profile` | `default` | the policy profile, `default` or `pressure` |
| `settingsFile` | the shipped policy | a policy file of your own, in place of the profile |

`profile` selects one of two shipped policy profiles: `default` (`project/profiles/default.json`, the default profile) or `pressure` (`project/settings-v3.json`, the pressure profile). `settingsFile` names a file of your own instead; it is read and checked the same way. Both are described in [docs/settings.md](docs/settings.md).

Do not add the plugin to a shared configuration while other sessions are running. It takes over the context of every session it loads into.

**Privacy:** `.folder-oc2` stores full session text in its journals inside your project directory. Add `.folder-oc2/` to your project's `.gitignore` (or point `stateDir` outside the repository) so transcripts are never committed.

## Tools the agent gets

- `fold_expand` reads back what a condensed record replaced. The handle is `blk:<n>` for a summary or `row:<n>` for a withheld exchange. Without `depth`, it returns the next summary level up. With `depth: "full"`, it returns the original rows, in pages.
- `fold_search` finds where earlier material was condensed. It returns handles and a short location line.
- `fold_ledger` reads the decision ledger as text: its head, every item with the record it rests on, and the reader's diagnostics — the same rendering a checkpoint projection carries. Read-only.

## Checks without a private host

These commands need nothing beyond the two checkouts and the toolchain:

```sh
cd project && cargo test && cargo build && cd ..
bun checks/plugin.ts
bun checks/pin.ts
bun checks/typecheck.ts
```

`plugin` needs no daemon. `pin` checks that `../folder` is at `project/folder.rev` with no tracked changes. `typecheck` needs `tsc`. Any other check runs as `bun checks/<name>.ts` and needs the daemon built in `project/target/debug/folder-oc2d`. Run the full local check suite with `bun tools/full-gate.ts` (also `bun run check:full`). Each check exits non-zero when it fails.

The maintainer full verification run (Lean build, axiom sweep, kernel tests, and OC2 checks) is `../folder/verify.sh --oc2` in the kernel repository. It runs Rust and Lean in a remote build container.

For that container run, `VERIFY_REMOTE`, `VERIFY_CT` and `VERIFY_SSH_KEY` are required and have no defaults.

## Known limits

- A single message larger than the window cannot be folded. The turn is refused, with both sizes in the error, when it is still over the window after every legal fold.
- A very long row is cut in the summary prompt, so the summariser reads only its start and end. The stored row is not changed, and `fold_expand` returns all of it.
- One writer per state directory. The daemon does not fence other processes.
- Token counts are a `div_ceil(4)` estimate (characters divided by 4, rounded up), not a provider's tokenizer.
- Recovery is exact or refused. A host that really removed rows must `reset` the session.
- Pressure targets are best effort, and the band is graded only when it can be met.
- Power-loss behaviour is not verified.

Details are in [docs/internals.md](docs/internals.md#known-limits).

## Documentation

- [docs/protocol.md](docs/protocol.md): the wire protocol.
- [docs/settings.md](docs/settings.md): the policy file, field by field.
- [docs/internals.md](docs/internals.md): layout, recovery, the wiring details, what the checks pin, and the known limits.

## Credits

folder-oc2 uses [billion-context](https://github.com/ranxianglei/billion-context): the title rules derive from it, under the MIT License and Additional Term in [NOTICE](NOTICE). Credit also goes to [acp-kernel](https://github.com/ranxianglei/acp-kernel) where applicable, as that term requires.

## Contributing and security

Discuss a change in an issue before you open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, use GitHub's private reporting, as described in [SECURITY.md](SECURITY.md).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
