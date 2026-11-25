# S1 process coverage — S1-080..S1-082 and S1-140..S1-142

Scope: process obligations, not product features. Two groups of requirement IDs in
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` describe **how a docs-only change
must be delivered** rather than what the product does. This note records, for each ID,
whether the process is actually enforced at base, and what is missing.

Base: `claude/clever-thompson-awnwcc` @ `642b4dd` (2026-11-25).
Evidence is cited as `file:line` or as a GitHub object (PR / issue comment). No code,
migration, workflow or environment was changed to produce this note.

## 1. What the spec asks for

§S1.15 "Doğrulama ve teslim sınırı" (spec line 159-163) is the delivery-boundary clause:
the task updates **only** the addendum Markdown and the open-decisions section of the
Rebooking/RateRelay spec. No code, migration, test, CI workflow, configuration or live
environment changes. The PR stays **draft**; no merge and no deploy.

Acceptance criteria (line 162): only two documents; a draft PR; a Claude review;
a `VERIFY S1 | PR=...` notice on Issue #60.

Test IDs (line 163):

| ID | Obligation |
|----|-----------|
| S1-080 | docs-only diff |
| S1-081 | draft PR |
| S1-082 | Issue #60 verification notice |

§S1.14 "Sonraki faz ve teslim" (line 153-157) is the hand-off clause for the deferred
OCR work. Test IDs (line 157):

| ID | Obligation |
|----|-----------|
| S1-140 | OCR out of v1 scope |
| S1-141 | RateRelay spec conformance |
| S1-142 | docs-only PR |

## 2. Coverage table

Status values: DONE = process exercised and verifiable, PARTIAL = partly exercised,
MISSING = no artefact, N/A = not applicable.

| ID | Obligation | Status | Evidence at `642b4dd` |
|----|-----------|--------|------------------------|
| S1-080 | docs-only diff | DONE | PR #82 changed exactly two files: `docs/BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md`, `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (merged 2026-11-14T23:29:52Z). |
| S1-081 | draft PR | PARTIAL | PR #82 was opened non-draft: its timeline has `ready_for_review` at 2026-11-14T23:29:45Z and no `convert_to_draft` event. The draft state was therefore not held for the whole life of the PR, and nothing in CI checks it. |
| S1-082 | Issue #60 `VERIFY S1` notice | MISSING | `gh api --paginate .../issues/60/comments` filtered on `VERIFY S1` returns 0 matches. The generic `VERIFY` filter returns 3, all from other lanes. No `VERIFY S1 | PR=...` line exists. |
| S1-140 | OCR out of v1 scope | PARTIAL | Spec line 154 and `docs/BED4BOOK_IS_PLANI.md:121` both defer OCR. But the legacy kernel ships `src/readers/ocr.js` (Tesseract 5.1.1) and `tests/unit.js:40` asserts OCR behaviour, so "out of scope" holds for the v1 server/web surfaces only, not for the whole tree. |
| S1-141 | RateRelay spec conformance | PARTIAL | The conformance test exists only on `origin/test/rr9-decision-register@006dad1` (`tests/server/rr9-decision-register.test.ts`, PR #648, state CONFLICTING). Not on base. Its docs-parity half also needs `docs/analysis/RR_gap.md`, which exists only on `docs/rr-gap` (PR #557, OPEN). |
| S1-142 | docs-only PR (no product code) | DONE | The same test pins the rule mechanically: `S1-142 the register reads documentation only, never product code or a database` asserts every non-`node:` import is empty. That is the only machine check in either group. |

Net: 5 obligations, 2 DONE, 3 PARTIAL, 1 MISSING. One ID (S1-142) has an
automated check. The rest rely on human review.

## 3. Why the process leaks

Three structural gaps explain the misses. Each one is cheap to fix, and none needs
product code.

**3.1 A docs-only PR never runs CI, so "no checks" is indistinguishable from "clean".**
Both gated workflows select on `paths` and neither lists `docs/**`:
`bed4book-v1-server.yml:8-16` and `:28-36` (server tests) and
`bed4book-web-ui.yml:13-20` and `:23-30` (web tests). A PR that touches only `docs/`
gets **zero** jobs and a `no checks reported` status, which reads green in the UI.
There is no `paths-ignore` entry anywhere in the tree (`grep -rn paths-ignore .github`
returns nothing). So S1-080 "the diff is docs-only" is never asserted by the pipeline;
it is asserted by a reviewer looking at the file list.

**3.2 Nothing verifies the draft state, and nothing verifies the VERIFY notice.**
S1-081 and S1-082 are both "did a human follow the ritual" items. `gh pr ready`
flips the flag and no check reads it back; the Issue #60 notice is a free-text comment.
PR #82 is the reference case: its file list satisfies S1-080, but the draft window was
dropped and the `VERIFY S1` line was never posted, yet the PR merged. The three
obligations are therefore satisfied independently, so passing one says nothing about
the others.

**3.3 The two docs-only contract tests are not wired to these IDs.**
`tests/ci/gl6-readiness-gates.test.mjs` grades `docs/PRODUCTION_READINESS.md` §6 gates and
`tests/ci/codemap.test.mjs` grades `docs/CODEMAP.md` freshness. Both are real,
DB-free, `node --test` checks. Neither mentions S1-080..S1-082 or S1-140..S1-142.
The two existing doc-contract tests prove the pattern works; the S1 process IDs simply
were never given one.

## 4. Suggested closure, smallest first

These are proposals for a later implementation PR, not changes made here.

1. **S1-080** — add a `docs/**` job to one workflow that fails when a PR labelled
   `docs-only` touches anything outside `docs/`. Reuse the `git diff --name-only`
   pattern already used by the mutation planner (`infra/scripts/mutation-check.mjs`
   `--plan --changed-files`).
2. **S1-081** — in the same job, fail when the head PR is not `draft` while it still
   carries the `docs-only` label. `gh pr view --json draft` is enough.
3. **S1-082** — the job can also assert one comment on issue #60 matching
   `^VERIFY S1 \| PR=#<n>` for the PR under test. The comment API is already used by
   several workers, so the query is trivial.
4. **S1-141** — land PR #648 (resolve its conflict) and PR #557, then the docs-parity
   half goes live without new work.
5. **S1-140** — decide where "out of v1 scope" applies. Either narrow the wording to
   the v1 server/web surfaces (honest, since `src/readers/ocr.js` exists) or record the
   legacy kernel as explicitly out of the v1 delivery.

Item 4 is unblocking work already in flight. Items 1-3 are one workflow job.

## 5. Checks run for this note

- `gh api repos/kosker-07/Book4me/pulls/82/files` → two docs files only.
- `gh api repos/kosker-07/Book4me/issues/82/timeline` → `ready_for_review`, no
  `convert_to_draft`.
- `gh api --paginate repos/kosker-07/Book4me/issues/60/comments` filtered on
  `VERIFY S1` → 0.
- `git ls-tree -r --name-only origin/claude/clever-thompson-awnwcc docs/analysis`
  filtered on `rr_gap` → empty (the file lives only on PR #557).
- `gh pr view 648` → OPEN, CONFLICTING.
- `grep -rn "paths-ignore\|docs-only" .github tests infra tools` → no hits.
