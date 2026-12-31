# Contributing to folder-oc2

## Discuss first

Open an issue before you open a pull request. Describe the problem and the change you have in
mind. A short discussion first
saves work on both sides, especially for changes to the wire protocol, the settings file, or
recovery and identity rules.

Pull requests are accepted only from the maintainer account (and future maintainers). A change to the kernel belongs in the
`folder` repository, not here: this repository pins the kernel revision in `project/folder.rev`.

## What a change needs

- **Tests that fail without the change.** A test that passes before and after the change does
  not show that the change does anything. Do not weaken or delete an existing test to make a
  change pass.
- **No new dependencies without a discussion.** The daemon has one dependency, `serde_json`.
  The shim has none. Keep it that way unless the issue agreed otherwise.
- **No default policy in the kernel.** Thresholds, budgets and target sizes belong to the
  settings file (the shipped `default` profile, `project/profiles/default.json`;
  `project/settings-v3.json` is the `pressure` profile; or a file the operator names), not to
  code that reads them with a fallback.
- **Doc comments that say why.** Explain the reason for a rule, not just what the code does.

## Running the checks

See the README for the commands that run without any private host. From the repository root:

```sh
bun checks/pin.ts --link
cd project && cargo test && cargo build && cd ..
bun checks/typecheck.ts
bun checks/plugin.ts
bun checks/pin.ts
```

`checks/pin.ts` fails unless `../folder` is checked out at `project/folder.rev` with no tracked
modifications. Checks that drive the daemon need `project/target/debug/folder-oc2d`, which
`cargo build` writes.

## Licence

folder-oc2 is licensed under Apache-2.0. By submitting a contribution, you agree that it is
licensed under Apache-2.0 as well.
