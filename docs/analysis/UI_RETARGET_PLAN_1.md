# UI-RETARGET-PLAN-1 - merge/retarget path for UI PRs with no base-rooted ancestor

Task: #1526 (docs only, follow-up to `UI_STACK_LEDGER_1`, PR #1521).

Measured on 2026-11-28 between 20:35Z and 21:15Z against base
`claude/clever-thompson-awnwcc` = `1e7b75b4`.

Nothing was retargeted, no UI branch was pushed to, no PR was closed. This document is a
plan: the order, the conflict lists, and the file counts a merger should expect at each step.

Method:

- every branch fetched with `git fetch --deepen=200` (the clone is shallow; a bare merge-tree
  then reports "unrelated histories" and the numbers are wrong);
- conflict list per PR = `git merge-tree --write-tree --name-only <base> origin/<branch>`,
  first line is the merged tree, the following lines are the conflicted paths (none, everywhere);
- "retarget diff" = `git diff --name-only <base> <merged-tree>`, i.e. exactly what the PR would
  show after its base branch is changed to `claude/clever-thompson-awnwcc`;
- "net after parent" = set difference between the child's retarget diff and the parent's, i.e.
  the files that are new to review once the parent has landed.

## 1. The stack as measured

| PR | branch | base ref recorded on the PR | state |
|---|---|---|---|
| #714 | `ui/claude-pc-r1-hotel-search` | base | MERGED |
| #756 | `ui/claude-pc-r2-shell` | base | MERGED |
| #812 | `ui/claude-pc-search-f2` | base | MERGED |
| **#778** | `ui/claude-pc-r3-tables` | base | **CLOSED, unmerged** |
| #807 | `ui/claude-pc-r4-ai-center` | `ui/claude-pc-r3-tables` | OPEN |
| #877 | `ui/claude-pc-staging-fix-1` | `ui/claude-pc-r3-tables` | OPEN |
| #894 | `ui/claude-pc-dash-r1` | `ui/claude-pc-r3-tables` | OPEN |
| #908 | `ui/claude-pc-onb-1` | `ui/claude-pc-r4-ai-center` | OPEN |
| #909 | `ui/claude-pc-audit-1` | `ui/claude-pc-onb-1` | OPEN |
| #946 | `ui/claude-pc-lang-1` | `ui/claude-pc-audit-1` | OPEN |
| #959 | `ui/claude-pc-crm-2` | `ui/claude-pc-lang-1` | OPEN |
| #1059 | `ui/claude-pc-trf-1` | `ui/claude-pc-crm-2` | OPEN |
| #1116 | `ui/claude-pc-trf-2` | `ui/claude-pc-trf-1` | OPEN |
| #1119 | `ui/claude-pc-own-1` | `ui/claude-pc-trf-2` | OPEN, **draft** |
| #1133 | `ui/claude-pc-perm-1` | `ui/claude-pc-own-1` | OPEN |
| #1140 | `ui/claude-pc-fin-ann` | `ui/claude-pc-perm-1` | OPEN |
| #1142 | `ui/claude-pc-atlas-export` | `ui/claude-pc-fin-ann` | OPEN |
| #1157 | `ui/claude-pc-otp-1` | `ui/claude-pc-atlas-export` | OPEN |
| #1178 | `ui/claude-pc-login-card` | `ui/claude-pc-otp-1` | OPEN |
| #1180 | `ui/claude-pc-positions` | `ui/claude-pc-login-card` | OPEN |
| #1197 | `ui/claude-pc-inv-1` | `ui/claude-pc-positions` | OPEN |
| #1201 | `ui/claude-pc-seal` | `ui/claude-pc-inv-1` | OPEN |
| #1202 | `ui/claude-pc-modprice` | `ui/claude-pc-seal` | OPEN |
| #1204 | `ui/claude-pc-staging-fix-2` | `ui/claude-pc-modprice` | OPEN |
| #1206 | `ui/claude-pc-tour-1` | `ui/claude-pc-staging-fix-2` | OPEN |
| #1210 | `ui/claude-pc-dept-2` | `ui/claude-pc-tour-1` | OPEN |
| #1218 | `ui/claude-pc-app-bar` | `ui/claude-pc-dept-2` | OPEN |
| #1219 | `ui/claude-pc-markup-2` | `ui/claude-pc-app-bar` | OPEN |
| #1222 | `ui/claude-pc-qlimit` | `ui/claude-pc-markup-2` | OPEN |
| #1223 | `ui/claude-pc-aipkg` | `ui/claude-pc-qlimit` | OPEN |
| #1284 | `ui/claude-pc-listfilter` | `ui/claude-pc-aipkg` | OPEN |
| #1294 | `ui/claude-pc-atlasauto` | `ui/claude-pc-listfilter` | OPEN |
| #1297 | `ui/claude-pc-own-1b` | `ui/claude-pc-atlasauto` | OPEN |
| #1302 | `ui/claude-pc-devreq` | `ui/claude-pc-own-1b` | OPEN |
| #1514 | `ui/claude-pc-export-1` | `ui/claude-pc-devreq` | OPEN |

Two side branches are rooted on base and are not part of this plan: #871 `crm-ui-1` and
#1158 `otp-trial`; the site branches (#911, #1216) are a separate line.

## 2. The problem in numbers

**There are zero textual conflicts anywhere.** All 31 branches in the table merge into
`1e7b75b4` with an empty conflict list. So the retarget is not a rebase job; it is a
review-hygiene job, and the only cost is diff size:

| rung | branch tip | retarget diff now | files net after the parent lands |
|---|---|---|---|
| #778 | `c06ca1ae` | 28 files, +1274/-33 | 28 (nothing to inherit) |
| #807 | `1f90b1c1` | 129 files | **101** |
| #877 | `0ce96861` | 40 files | **12** |
| #894 | `50dd9a8f` | 57 files | **29** |
| #908 | `b631935f` | 142 files | 13 |
| #909 | `18cfbf84` | 150 files | 8 |
| #946 | `3c92daef` | 161 files | 11 |
| #959 | `5d7e778f` | 173 files | 12 |
| #1059 | `9b91e3bd` | 177 files | 13 |
| #1116 | `efe75984` | 187 files | 10 |
| #1119 | `46b7ebdd` | 190 files | 3 |
| #1133 | `d64edf36` | 200 files | 10 |
| #1302 | (devreq) | 411 files | not sized |
| #1514 | (export-1) | **421 files** | not sized |

Read the third column as "what a reviewer sees if this PR is retargeted to base today":
#807 would show the 28 r3 files it inherited as if they were its own work; #1514 would show
the whole ladder. The fourth column is the same PR after its parent has landed.

## 3. Retarget order for #807, #877, #894

Step 0 - r3 content. `#778 ui/claude-pc-r3-tables` is CLOSED unmerged and its 28 files
(+1274/-33) exist nowhere on base. Every child of r3 inherits them, so they must land first,
either by re-opening #778 or by re-issuing its branch as a fresh base-rooted PR. That is a
merger/owner decision; this lane cannot do it.

Step 1 - the three r3 children, in any order. `git merge-tree` between each pair
(`r4-ai-center` + `staging-fix-1`, `dash-r1` + `r4-ai-center`, `dash-r1` + `staging-fix-1`)
is clean, so they do not collide with each other either:

- #807 first if the reviewer wants the biggest slice early (101 net files);
- #877 (12) and #894 (29) are small and independent.

After step 1 the base carries r3 plus those three, and the rest of the ladder can follow.

## 4. The r3 chain

The chain is a strict ladder: each PR's branch is the base of the next. Retarget one rung
only after its parent has landed, otherwise the retarget diff re-shows the parent's files.

Order:

1. #807, #908, #909, #946, #959, #1059, #1116, (#1119), #1133, #1140, #1142, #1157, #1178,
   #1180, #1197, #1201, #1202, #1204, #1206, #1210, #1218, #1219, #1222, #1223, #1284, #1294,
   #1297, #1302, #1514.

Per-step expectations (net new files when the parent is already on base):
#908 13, #909 8, #946 11, #959 12, #1059 13, #1116 10, #1119 3, #1133 10. The remaining
rungs were not sized one by one; the aggregate is 411 files at #1302 and 421 at #1514, which
is the number that argues for walking the ladder rather than retargeting the tail.

Practical note: a rung that has merged base into itself reports a larger `parent...child`
diff than its own work (e.g. #959 shows 169 files / +26,640, of which 103 are `.md` design
files and 21 are `server/*.ts` that came from a base merge). Use the retarget-diff numbers
above, not `parent...child`, when quoting sizes.

## 5. The own-1 chain: #1119 and #1133

`#1119 ui/claude-pc-own-1` is a **draft** with 7 files (+191/-36) and no verdict comment
(0 ACCEPTED/REJECTED/HOLD/VERIFY on the PR). Its own content:

| file | what it does |
|---|---|
| `web/app.js` | 84 lines changed: open-for-sale target picker, owner shown read-only |
| `web/i18n.js` | +40 lines, `own.*` keys |
| `web/contract-import.js` | 7 lines: owner field removed from the import preview |
| `tests/e2e/own-sale-ui.e2e.mjs` | new 88-line e2e |
| `tests/e2e/admin-login.e2e.mjs` | 2 lines: drops the `ownerAgencyId` select step |
| `tests/e2e/hotel-inventory.e2e.mjs` | 4 lines: same removal, 3 call sites |
| `.github/workflows/bed4book-web-ui.yml` | +2: runs `own-sale-ui.e2e.mjs` |

`#1133 ui/claude-pc-perm-1` sits directly on it with 17 files (+865/-7):
`web/users-permissions.js` (new), `web/app.js`, `web/i18n.js` (+232, `perm.*`),
`web/service.js`, `web/departments.js`, `web/styles.css`, `tests/e2e/perm-ui.e2e.mjs`,
`tests/e2e/department-landing.e2e.mjs`, design docs and 6 screenshots, plus the workflow line
for `perm-ui.e2e.mjs`.

### Can #1133 be retargeted one rung down (to #1116 / `trf-2`) without losing files?

Textually yes: merge-tree of `trf-2` + `perm-1` is clean, and the retarget diff is 21 files
(+1056/-43), the union of #1119's and #1133's own deltas, because the `perm-1` branch contains
`own-1`'s commits. **No file is lost**: over the two merged trees, `own-1`'s file set is a
subset of `perm-1`'s (0 paths missing).

What is lost is the review trail, not the content. Retargeting #1133 to `trf-2` makes a
non-draft PR carry #1119's own-sale work (7 files) that no reviewer ever signed off, and leaves
#1119 a draft whose content is then on the ladder twice. That is the same shape as the #778 to
#807 problem, one rung down.

Two options, in order of preference:

1. Get a verdict on #1119 first (7 files, +191/-36, `mergeable: true`, clean vs base) and land
   it on the ladder; then #1133's retarget shows 10 net-new files. Cost: one small review.
2. Retarget #1133 straight to `trf-2` and accept the 21-file diff, with the own-sale rows
   named in its body so the reviewer knows which 7 files arrived unreviewed.

Do **not** re-cut #1133 by cherry-picking its 17-file delta onto `trf-2`: that drops
`own-sale-ui.e2e.mjs`, `web/contract-import.js` and the workflow line, and the two e2e
owner-field removals have no other carrier in the repo (`git grep ownerAgencyId tests/e2e` on
base finds only the old form). Nothing else in #1119 is missing when the branch is retargeted
rather than re-cut.

### Duplicate hazard: #1297 `own-1b`

`#1297 ui/claude-pc-own-1b` (OPEN, non-draft, 14 files, base `atlasauto`) carries a **second**
implementation of the same own-sale work: `tests/e2e/own-sale-ui.e2e.mjs`, `web/app.js`,
`web/contract-import.js`, `web/i18n.js` plus design docs and before/after screenshots. The two
branches merge clean textually, but they are the same feature twice; landing both would apply
own-sale twice. A merger must pick one carrier, and this note exists so that pick is deliberate.

## 6. What this document does not do

- no `gh api -X PATCH .../pulls/N -f base=...` was called;
- no push to any `ui/*` branch, no rebase, no cherry-pick, no branch deletion;
- no PR closed, no #778 re-opened, no issue state changed.

## 7. If a merger wants to execute (reference commands)

```bash
# conflict check for the next rung, read-only
git fetch --deepen=200 origin <base> ui/<branch>
git merge-tree --write-tree --name-only origin/<base> origin/ui/<branch>   # first line = tree
git diff --name-only origin/<base> <tree> | wc -l                          # retarget diff size

# retarget one PR (merger/code lane only, not this lane)
gh api -X PATCH repos/kosker-07/Book4me/pulls/<n> -f base=claude/clever-thompson-awnwcc
```

## 8. Evidence

| claim | source |
|---|---|
| #778 CLOSED unmerged; #714/#756/#812 MERGED | `gh pr list --state all --json number,state` |
| zero conflicts at every rung | `git merge-tree --write-tree --name-only 1e7b75b4 origin/ui/*`, 31 branches, empty tail |
| r3 = 28 files, +1274/-33 | `git diff --shortstat 1e7b75b4...origin/ui/claude-pc-r3-tables` |
| retarget sizes 28 to 421 | merge-tree tree diff vs `1e7b75b4`, per rung |
| #1119 draft, 7 files, 0 verdicts | `pulls/1119` (`draft: true`, `changed_files: 7`) plus `issues/1119/comments` filter |
| #1133 own delta 17 files | `git diff --shortstat origin/ui/claude-pc-own-1...origin/ui/claude-pc-perm-1` |
| own-1 file set inside perm-1 | set difference over the two retarget diffs = 0 paths |
| #1297 second own-sale variant | `git diff --name-only atlasauto...own-1b`, 14 files |
