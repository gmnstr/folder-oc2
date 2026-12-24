# Security policy

## Supported versions

Only the latest 0.1.x release receives security fixes.

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately
through GitHub's private vulnerability reporting on this repository:
open the Security tab, then choose "Report a vulnerability".

Include:

- the commit or version you tested, and the kernel revision in `project/folder.rev`,
- the steps that reproduce the problem,
- what you expected and what happened.

A problem in the kernel itself, `folder`, belongs in that repository's own
security report. Say so in your report if you are not sure which one it is.

## What counts

Reports are in scope when they show any of the following:

- A commit, in the kernel or through the shim, that loses source material, or
  attributes source material to the wrong message, block or session.
- Recovery that accepts a damaged store and returns it as valid.
- Path handling in the daemon or the shim that reads or writes outside the state
  directory, or accepts a path that should be rejected, including a `settingsFile`
  or `stateDir` that should be refused.
- The shim forwarding a request to the daemon, or a summary to the model, that
  carries another session's rows.

Reports about behaviour that is documented as a limit, such as the one-writer rule per
state directory or power-loss behaviour that the roadmap says has not been verified, are
welcome as issues, not as security reports.
