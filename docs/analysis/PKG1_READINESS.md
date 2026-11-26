# Package 1 readiness for the owner preview (7 Dec)

Scope: the nine Package 1 areas named in #1008 — shell, Commercial + CRM, search + filters, tables,
dashboard, AI Center, DMC onboarding, plus the audit and language rungs that sit on top of them.
This is a readiness check, not the owner yes/no list (#828).

Data: REST only, snapshot base `a39becf4` (2026-11-26T14:15Z), **re-read at 17:52Z** (§2 rows and
§3/§4 carry the 17:52Z check-run state; a `re-running` / `queued` / `none run` cell means no
conclusion on the head yet, not a failure). Per PR: live head, `mergeable`,
`changed_files`, the `web` / `server` check-runs **on that head**, and whether the body carries
screenshots, a "Skills used" section and a spec table. Nothing here is taken from a PR description;
every cell was re-read from the API at 14:15-14:20Z.

## 1. The brief's stack order is wrong — the real graph has 11 PRs and 2 branches

#1008 lists `#714 -> #812 -> #756 -> #871 -> #778 -> #877 -> #894 -> #807 -> #908 -> #909`.
The live `base.ref` of each PR gives a different shape:

```
claude base
 └─ #714  ui/claude-pc-r1-hotel-search   (26 files)
     ├─ #812  ui/claude-pc-search-f2     (47)   search + filters
     └─ #756  ui/claude-pc-r2-shell      (92)   app shell
         ├─ #871  ui/claude-pc-crm-ui-1  (28)   Commercial + CRM
         └─ #778  ui/claude-pc-r3-tables (40)   tables / row actions
             ├─ #877  ui/claude-pc-staging-fix-1 (15)
             ├─ #894  ui/claude-pc-dash-r1       (33)  dashboard
             └─ #807  ui/claude-pc-r4-ai-center  (101) AI Center
                 └─ #908  ui/claude-pc-onb-1     (19)  DMC onboarding
                     └─ #909  ui/claude-pc-audit-1 (14)
                         └─ #946  ui/claude-pc-lang-1
                             └─ #959  ui/claude-pc-crm-2 (10) customer 360 + cases
```

Two facts follow. First, `#812` is a sibling of `#756`, not a rung on the trunk: it only needs #714.
Second, the trunk is seven deep and `#959` (the CRM-2 screen set, issue #944) sits at the bottom
behind two rungs the brief does not mention (`#946` language, `#959`).

## 2. Item-by-item

| Area | Task | PR + head | Stack place | web CI at head | server CI at head | Screenshots | "Skills used" | Spec table in body | Blocker |
|---|---|---|---|---|---|---|---|---|---|
| Search results | #714 | #714 @`59d4a539` | 1 (of base) | success | none run | 21 files | yes | no S1 clause | needs a verdict; 26 files, unblocks 4 children |
| Search + filters | #730 | #812 @`fc158e1a` | child of #714 | success | success | 18 | yes | S1.1 only | needs #714 merged first |
| App shell / menu | #716 | #756 @`ad597303` | 2 | success | re-running | 46 | yes | S1.2, S1-010 | server job re-running at head (was red at 14:15Z) |
| Commercial + CRM | #859 | #871 @`2a10f152` | 3 | success | success | 13 | yes | S1.2 | green at head; needs #756 merged first |
| CRM-2 (360, cases) | #944 | #959 @`6b216d12` | 11 (deepest) | queued | none run | **none** | yes | S1.2, S1.21 | 9 rungs above it; no screenshots; web job still queued |
| Tables / row actions | #721 | #778 @`939793f5` | 3 | **failure** | **failure** | 23 | yes | no S1 clause | both jobs red at the new head + REJECTED verdict (one CSS fix + one e2e assert) |
| Staging fixes | #877 | #877 @`0ce96861` | 4 | success | none run | 4 | yes | no S1 clause | needs #778 |
| Dashboard | #732 | #894 @`50dd9a8f` | 4 | success | none run | 16 | yes | no S1 clause | needs #778 |
| AI Center | #723 | #807 @`409bfe51` | 4 | success | none run | 76 | yes | no S1 clause | web green at the new head; 101 files |
| DMC onboarding | #896 | #908 @`b6b76af9` | 6 | success | none run | 7 | yes | no S1 clause | needs #807 |
| Audit screens | — | #909 @`7b2659dd` | 7 | success | none run | 4 | yes | S1.3 | needs #908 |
| Language switch | — | #946 @`fbcaefc4` | 8 | success | none run | 7 | yes | no S1 clause | needs #909; 15 files; the CRM-2 base |

All twelve PRs I read report `mergeable: true`, `draft: false`. "none run" means the head carries no server
check-run at all (a UI branch that touched only `web/` skips the server workflow by path filter) —
that is not a failure, but it does mean nobody has run the server suite on those heads.

## 3. What is actually ready to show the owner

Nothing is showable from a merged branch today: `git ls-tree` on base `a39becf4` has no
`web/` change from any of these twelve. Every screen in Package 1 lives on an unmerged branch.
So "ready" here means "ready to merge into the trunk", and only three items are in that state:

1. **#714** (search results) — web green, no conflict, four children waiting.
2. **#812** (search + filters) — web and server both green; it is the cheapest first merge.
3. **#871** (Commercial + CRM) — web and server both green at 17:52Z (the server job was red at
   14:15Z), clean, but it sits on #756 and cannot land before it.

Everything below #756 waits on the shell.

## 4. The gate moved: one PR is red, one is mid-run, the rest are green

At 14:15Z three heads carried a red `server` job. At 17:52Z the picture changed:

- **#778 is red on both jobs** (`939793f5`). That is worse than at 14:15Z and it is the only PR in
  the set with a red `server` conclusion. It also has a REJECTED verdict, so the fix is a code change
  on its branch, not a re-run.
- **#756 has no `server` conclusion yet** (`ad597303`, job re-running). Its `web` job is green.
  Whatever the re-run reports decides whether the shell rung is mergeable.
- **#871 went green on both jobs** (`2a10f152`) — the 14:15Z "three red server jobs" is now one.
- `#959` has a queued `web` job and no screenshots.

A green `web` job proves the screenshots render; it says nothing about the API the screens call, and
the `server` job is the one that runs the integration suites. So #778 still blocks the trunk, and
#756 blocks everything below it until its re-run lands.

Note the asymmetry: the UI branches that only touch `web/` get no server job at all (`#714`, `#877`,
`#894`, `#908`, `#909`, `#959`). That is the documented path filter, not a gap in the branch.

## 5. Evidence package for the owner

| Requirement on every Package 1 PR | Present | Missing |
|---|---|---|
| Before/after screenshots | 12 of 13 (only #959 has none) | #959 |
| "Skills used" section | 13 of 13 | — |
| Spec table quoting S1.2 / S1.3 | 5 of 13 (#756, #812, #871, #909, #959) | #714, #778, #877, #894, #807, #908, #946 |

The owner will ask which spec clause each screen satisfies. Eight PRs answer that only in prose or
not at all. That is a 10-minute edit per PR body, and it is the cheapest way to make Package 1
reviewable.

## 6. Muted items — what each waits on

- AI Center annotations and the agent cards (#807) wait for the budget/`ai_runs` server side; the
  `ai-center` routes exist on base, so the screen is display-only until the AI store lands.
- DMC onboarding approval actions (#908) wait on `PUT /api/admin/agencies/:id/modules` +
  `POST /api/admin/packages`, which is #855 per `PERM-MATRIX` (#860). Without a package row a fresh
  DMC still resolves to an empty menu.
- CRM-2 (#959) waits on #424 (customer 360) and #465 (cases) for its data, and on the ten rungs
  above it for its UI base.
- Dashboard (#894) is real data, but its KPI cards read routes that already exist on base, so the
  only mute is the parent #778.

## 7. What must happen, in order, for 7 December

1. **Today:** verdicts on #714 and #812 (both green, no conflicts). Merge #714 → #812 can follow.
   #871 is also green on both jobs now and only waits on #756.
2. **This week:** the critical path is two items, not three — read the #756 `server` re-run and fix
   the #778 red jobs (web + server). #871 needs no work; it lands with #756.
3. **Then merge the trunk in order:** #756 → #778 → #807 → #908 → #909 → #946 → #959, picking up
   #871 (Commercial/CRM), #877 (staging fixes) and #894 (dashboard) as their parents land.
4. **In parallel:** add the spec table to the eight bodies and the screenshots to #959, per §5.
5. **7 Dec decision point:** if step 2 is not green by 4 Dec, the owner preview shows search
   (#714/#812) plus the shell, and the AI Center / onboarding / CRM-2 screens move to preview 2.
   Do not show a screen whose server suite is red.

## 8. Sources

- PR facts: `repos/kosker-07/Book4me/pulls/<n>`, `.../files`, `.../commits/<sha>/check-runs`, at
  14:15-14:20Z on 2026-11-26, **re-read at 17:52Z** for the heads and check-run conclusions in §2-§4.
- Stack: each PR's `base.ref` field, not the brief. `#946` is `ui/claude-pc-lang-1` based on
  `ui/claude-pc-audit-1`; `#959` is based on `ui/claude-pc-lang-1`.
- Issue→PR map for the task numbers in #1008: #716→#756, #730→#812, #721→#778, #732→#894,
  #723→#807, #859→#871, #896→#908, #944→#959.
- Base check: `git ls-tree -r --name-only origin/claude/clever-thompson-awnwcc web | wc -l` and
  `git diff --stat origin/claude/clever-thompson-awnwcc -- web` both show no Package 1 change.
