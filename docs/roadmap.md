# Roadmap

These are the next steps, in no set order. None of them has a date.

## Done

- OpenCode 2: the shim and daemon run as a working client. It was tested with OpenCode 2.5.1
  for the v0.1.0 release.

## Next steps

- **Wider distribution.** Publish the kernel and the daemon as packages, so a consumer no
  longer needs a sibling `folder` checkout at the pinned revision to build.
- **Hardening of the public interface.** Treat the wire protocol and the settings file as
  versioned contracts: state the refusal and error shapes, and keep the one-writer rule per
  state directory checked rather than assumed.
- **Power-loss behaviour.** The checks model fsync and rename ordering. No run has cut power
  to a real machine, so the store's behaviour in that case is not verified.

## 1.0

1.0 is the next steps above, done, together with the client goals below as far as those clients allow them.

## Further clients (goals)

These are goals, not commitments. Each one depends on the client offering a hook that is good
enough to carry the same folding contract. Where a client does not offer one, the goal waits.

- Claude Code
- Codex
- DSH
- Hermes
- Gemini CLI
- Goose
- pi (experimental)
