# CI-6 — nightly-only mutation + NIGHTLY RED alert

Owner order v2 §6. PR CI stays fast: server and web checks. Mutation sweeps and perf smoke run
nightly, on manual dispatch, or on a PR that carries the `mutation` label.

## Before

| Event | server | perf | mutation-plan | mutation | mutation-final |
| --- | --- | --- | --- | --- | --- |
| PR | yes | no | yes (plan ran on every PR) | no | no |
| push | yes | no | yes | no | no |
| schedule / dispatch | yes | yes | yes | yes | yes |

A red nightly was invisible: nothing reported it.

## After

| Event | server | perf | mutation-plan | mutation | mutation-final | nightly-alert |
| --- | --- | --- | --- | --- | --- | --- |
| PR | yes | no | no | no | no | no |
| PR + `mutation` | yes | no | yes | yes (`--affected`) | yes | no |
| push | yes | no | no | no | no | no |
| schedule / dispatch | yes | yes | yes (full sweep) | yes (full sweep) | yes | yes |

`mutation-plan` got the same event gate as `mutation`, because only the mutation job consumes it.
The CI-3 and CI-5 contract tests used to live inside `mutation-plan`; they now run in the fast
`server` job (`node --test "tests/ci/*.test.mjs"`), together with the CI-6 contract.

## NIGHTLY RED alert

`nightly-alert` needs `server`, `mutation-plan`, `mutation` and `mutation-final`, and holds
`issues: write` on its own job only.

- Red run (any needed job `failure` or `cancelled`, which includes a shard with an escaped
  mutation `KAÇTI`): it opens the issue `NIGHTLY RED — mutation` when none is open, otherwise
  comments on it, and posts the same summary on tracking issue #60.
- Summary body: run URL, base sha, event, job results, selected mutation IDs, escaped IDs.
  Escaped IDs are read from the failed shard logs, because `mutation-check.mjs` prints them in
  the mutation table only.
- Green run: comments "Green nightly — closing." on the open issue, closes it, and posts the
  same line on #60.
- The job never runs on `push` or `pull_request`, labelled or not.

## Trigger a manual sweep

Actions → `BED4BOOK v1 server checks` → Run workflow (branch `claude/**` or `main`). To run the
sweep on one PR without waiting for the night, add the `mutation` label.

## Contracts

`tests/ci/ci6-nightly-mutation.test.mjs` (CI6-T1..T4) reads the workflow through
`tests/ci/workflow-model.mjs`, a small dependency-free YAML subset reader, and evaluates each
job `if:` expression for `pull_request`, labelled `pull_request`, `push`, `schedule` and
`workflow_dispatch`.
