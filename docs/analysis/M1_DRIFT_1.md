# M1 drift - ACCEPTED at an older sha: pure base merge or a code change?
**Status:** analysis, docs only. **Base:** `165858b8` (`claude/clever-thompson-awnwcc`),
measured 2026-11-28. **Source:** `docs/analysis/M1_PR_TRIAGE_6.md` section 3 (PR #1421).
`ACCEPTED @ <sha>` names the commit a reviewer approved. When the PR head has moved since,
the verdict covers an older tree. This sheet answers the only question the merge train needs:

**is the difference a pure base merge, or did the branch change on its own after the verdict?**

## Method

For every drifted V1 code PR in triage section 3 (verdict names an 8-char sha, and that sha is
not the head):

1. Walk the **first-parent chain** from the head down to the verdict sha. Commits that arrive
   through a merge's second parent are not branch work and are skipped.
2. A merge on that chain is a **base merge** when its second parent is an ancestor of
   `origin/claude/clever-thompson-awnwcc`. `git show --cc --name-only` then shows only
   conflict-resolution hunks; `docs/CODEMAP.md` and `tests/ci/ci3-baseline.json` are generated
   and are not counted as code.
3. Any other commit is an own change. Its files come from `git show --name-status`.

Classes: **pure base merge** (nothing but base merges and generated-file hunks), **baseline-only**
(own commit that only rewrites `docs/CODEMAP.md` / `tests/ci/ci3-baseline.json`), **stack merge**
(the branch merged its own parent feature branch, so the PR now carries the parent's content),
**code change** (real files changed after the verdict), **unproven** (the shallow clone cannot
reach the verdict sha on the first-parent line, so no claim is made).

## Totals

39 code PRs carry an `ACCEPTED @ <sha>` that is not their head: **15 pure base merge**,
**15 code change**, **7 stack merge**, **2 unproven**.
Eight further drifted PRs are docs-only and are out of scope here.

## Rows (newest head commit first)
| PR | title | ACCEPTED @ | head | class | commits after the verdict | files changed since the verdict |
| --- | --- | --- | --- | --- | --- | --- |
| #1225 | feat(S4.15): supplier query limits, operator limits API and  | `147fbbac` | `8cb045ec` | code change | 8cb045ec | `server/app.ts`, `server/report-routes.ts` |
| #1274 | PROD-PERM-1: product writes need can_load_products (sub-agen | `e13f519f` | `d493b9c2` | pure base merge | - | - |
| #349 | LOC1: location lookup API for search autocomplete | `2bf93f43` | `79defc37` | code change | 79defc37, 2a39064a | `server/app.ts` |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (DAS | `90ec20bc` | `617f02b3` | code change | 617f02b3, 4a3cc008, a21c8f3c (+1) | `docs/CODEMAP.md`, `server/app.ts` |
| #1395 | feat(ai-router): enforce provider data classes (S2 A4 AC03,  | `bbc0ee08` | `3754f296` | stack merge (parent branch) | 3754f296 | - |
| #1392 | feat(ai): queue a run with no eligible provider and alert th | `6c9b4957` | `4cc9ad41` | stack merge (parent branch) | 4cc9ad41 | - |
| #1234 | feat(ai): S2 A4 paid provider router + operator provider lis | `84e6d0a1` | `05eeb772` | pure base merge | - | - |
| #846 | feat(search): machine-readable result state (ok/no_offer/par | `f44bf089` | `44b9a48e` | pure base merge | - | - |
| #1261 | feat(site-apply): public application endpoint + operator app | `ad5d93cf` | `bdf0450f` | pure base merge | - | - |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #38 | `a51d7758` | `08591ca2` | code change | 08591ca2, 524ffb05 | `docs/CODEMAP.md`, `server/app.ts` |
| #1393 | fix(assist): tenant runs honor the DMC monthly AI package qu | `e03f10e3` | `be502c16` | code change | 7684c375 | `server/app.ts` |
| #913 | feat(finance): collections and pay-outs post to the ledger ( | `ade38959` | `ef570bfb` | code change | ef570bfb | `server/finance-routes.ts` |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted devic | `2938f05d` | `158272ae` | code change | 158272ae | `server/admin-routes.ts`, `server/app.ts` |
| #1343 | feat(list): server paging + filters for reservations, hotels | `8be17c35` | `24794697` | code change | 24794697 | `server/app.ts` |
| #1387 | fix(perm): flagged sub-agency publish targets + active-maste | `047a5cf4` | `2e5ec490` | stack merge (parent branch) | 2e5ec490 | - |
| #1359 | S1-347e: flagged sub-agency reads what it loaded (stacked on | `7780e9c2` | `981683f2` | stack merge (parent branch) | 981683f2 | - |
| #1011 | feat(trf-ops): job lookup by booking, region list, missing-f | `27f00c86` | `f7e5d554` | code change | f7e5d554, 800973a5, 9a0c216f (+5) | `server/transfer-ops-routes.ts`, `tests/server/transfer-ops.integration.test.ts` |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.27 —  | `fb8f261d` | `58eaf815` | code change | 58eaf815, 9f579431, 9b69fcf5 (+1) | `tests/server/transfer-ops.integration.test.ts`, `tests/server/trf-sale-1.integration.test.ts` |
| #369 | feat(tr2a): transfer contract schema 098 and pure validator/ | `e75b5f2b` | `1b95cfb0` | code change | 1b95cfb0, 27aa14c2 | `server/app.ts`, `server/contract-import-routes.ts`, `server/contract-import/grid-reader.ts`, `server/transfer-contract-routes.ts` (+2) |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (kid  | `e6f97f1b` | `50334610` | code change | 50334610 | `server/app.ts`, `server/quotes.ts` |
| #907 | test(sec): tenant isolation for agency, user, mail and inbou | `21274dd5` | `87666089` | unproven (clone boundary) | 87666089, cc2f62bd, ffef8267 (+186) | `.dockerignore`, `.env.example`, `.github/workflows/bed4book-check.yml`, `.github/workflows/bed4book-v1-server.yml` (+219) |
| #1093 | FIN-STMT-1: account statement with ledger movements, PDF and | `3cbd5210` | `abed8b1a` | pure base merge | - | - |
| #1229 | feat(ai): ATLAS-EXPORT-1 — the assistant sends reports as PD | `d818ffcb` | `afd244c7` | code change | afd244c7, 295978cf | `server/app.ts`, `server/audit-read-routes.ts`, `server/export.ts`, `server/report-routes.ts` |
| #1058 | fix(trf-fx): report unavailable currencies instead of droppi | `f82ed75e` | `004de6c7` | stack merge (parent branch) | 004de6c7, 2a95dc18, e057f24a | - |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | `74471203` | `a080aeb0` | code change | d6f575f3, 9f9d4470 | `docs/CODEMAP.md`, `server/app.ts` |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operato | `690d15fd` | `4afd31e0` | pure base merge | - | - |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolment | `283b098b` | `5f1b6018` | code change | 5f1b6018 | `web/i18n.js` |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract +  | `0db3e525` | `13b75eb6` | pure base merge | - | - |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief | `8c7cb80a` | `d49fbcc7` | stack merge (parent branch) | ffe89130 | - |
| #917 | feat(voucher-i18n): document-language voucher + proforma fix | `56b1c6a5` | `c05a62ea` | pure base merge | - | - |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | `19947064` | `84c90742` | pure base merge | - | - |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop | `a798d67b` | `b15a356d` | pure base merge | - | - |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is rea | `9f41e16a` | `5c27530e` | pure base merge | - | - |
| #999 | Department monitors: reservations + finance counts that open | `21680f15` | `153724ac` | pure base merge | - | - |
| #921 | CI-19 warm up search smoke and remeasure p95 once | `1959aac4` | `fd2d2bbb` | pure base merge | - | - |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared jou | `17945feb` | `a9ff5f87` | stack merge (parent branch) | a9ff5f87, e5060c11 | - |
| #818 | test(s1-001): three-panel isolation named test (#789) | `a39becf4` | `bcc27213` | unproven (clone boundary) | 1629d351, 6b813dc0, d7d9b233 (+184) | `.dockerignore`, `.env.example`, `.github/workflows/bed4book-check.yml`, `.github/workflows/bed4book-v1-server.yml` (+220) |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel catalog  | `e4507c41` | `4f742d48` | pure base merge | - | - |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-book ( | `ba5253ff` | `f449c5ae` | pure base merge | - | - |


## What the merger should do
- **Pure base merge (15):** #1274, #1234, #846, #1261, #1093, #605, #608, #917, #941, #926, #1001, #999, #921, #836, #346. The verdict still describes the
  branch's own diff; only base moved. Merge on the exact-head CI result, no new review needed.
- **Code change (15):** #1225, #349, #774, #671, #1393, #913, #932, #1343, #1011, #1128, #369, #408, #1229, #901, #1158. Files changed after the approved sha.
  Ask for a re-review of those files, or at least an exact-head CI run, before merging.
- **Stack merge (7):** #1395, #1392, #1387, #1359, #1058, #590, #1019. The head merged a parent feature branch,
  so the PR diff now includes the parent's content. Re-check the file list against the PR body;
  the parent PR must land first.
- **Unproven (2):** #907, #818. The local clone is shallow and cannot walk back to the
  verdict sha. The visible own commits in both are test-only (`tests/server/*.integration.test.ts`),
  but treat the class as unproven until a full clone confirms it.


## Refresh
```bash
git show origin/docs/m1-triage-6:docs/analysis/M1_PR_TRIAGE_6.md | sed -n '78,232p'
# per PR: first-parent walk head -> verdict sha, check each merge's 2nd parent with
#   git merge-base --is-ancestor <p2> origin/claude/clever-thompson-awnwcc
#   git show --cc --name-only <merge>
```
