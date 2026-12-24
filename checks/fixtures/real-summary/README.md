# Recorded summary run

One run of the replay harness with a real summary model, recorded on 2026-11-16
through `checks/real-summary-capture.ts`. `checks/real-summary-fidelity.ts` and
`checks/real-summary-retrieval.ts` grade it when they are started without a
directory, which is how `verify.sh` starts them.

- The conversation is the harness's generated prose workload (160 turns, seed 2,
  the `batched` arm). It holds no real session text.
- It is a recording, so it tests the graders and this one run. It does not test
  what the current summary prompt or model writes. For that, record a new run and
  pass its directory.
- Source: `system/Meta/reports/2026-11-16-acp-oc2-batched-release-readiness/measure/paid-matrix/runs/batched/s2`
  in the vault. The files are unchanged apart from compression.
