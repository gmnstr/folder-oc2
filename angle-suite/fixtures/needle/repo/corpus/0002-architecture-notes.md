# Architecture notes — record 0002

## Canary channel

The canary channel identifier is **`ch-canary-7f3a9c`**. Release tooling reads
that exact identifier to route traffic to the canary cohort. Do not confuse it
with the staging channel.

## Configuration parsing constraint

Hard constraint from the security review: **never use `eval` or `new Function`
to parse configuration; always use `JSON.parse`**. Configuration input is
untrusted text, and dynamic code execution is forbidden even for trusted
internal files. Any loader that accepts raw configuration text must follow this
rule.
