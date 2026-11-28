# M3 status (Mon 21 Dec) — item by item

**Task:** #1389 M3-STATUS-2 (successor of #1326 / PR #1328).
**Base:** `165858b8` (codemap commit on top of `3a066bf0`, the merge of #920).
**Snapshot:** 2026-11-28 12:50–13:00 UTC. 330 open PRs.
**Sources:** `/1196` §1 (M3 contents) and §3 (merge list), `pulls/<n>` head + `base.ref`,
`commits/<sha>/check-runs`, `pulls/<n>/reviews` + issue comments for the verdict,
`compare/<head>...ui/preview` for the preview column, branch test files for the spec IDs.
**Limit:** the merge list and the verdict lines move within minutes. Every cell below names the
sha it was measured at; re-read a cell before acting on it.

## Ozet (TR)

M3'teki 12 kalemin 5'i (ATLAS komutlari #1193, resale + Special Offer #1220, modül fiyat #1217,
AI Router #1234/#1392/#1395, ATLAS auto sunucu #1172) sunucu tarafinda hazir ve yesil.
UI hattinin tamami tek bir ortak hatadan kirmizi: `ui/preview` uzerinde mobil giris sonrasi
`#app` gizli kaliyor (`admin-login.e2e.mjs:124`), bu yuzden hatta bagli 8 PR'in `web` isi de
kirmizi. 21 Aralik'a yetismeyecek kalemler: #1188 modül fiyat UI (parça 2 hic yapilmadi),
#1193 disinda ATLAS UI (feed #1294 reddedildi), #1144 MARKUP-2 ve #1200 AI Center UI (karar yok),
#1158 2FA ekrani (dal kirli).

## Items

| # | Item (issue) | Server PR @ head | UI PR @ head | Verdict @ head | Exact-head CI | Merge-list position | Spec test IDs in the PR tests | On ui/preview | Gap |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Package 2 + corporate site, #1214 A + B | — (site only) | A: #1216 `ui/claude-pc-site-fix` @ `1507f68c`; B: #1218 `ui/claude-pc-app-bar` @ `520d44e0` | A: **ACCEPTED / READY TO MERGE** @ `1507f68c` (27 Nov 10:31Z). B: none | A: source=success, browser=success, Graphify=success. B: web=**failure** (shared mobile login) | §8 "delivered to finish" list (#1216/#1218); not in the F7 order | A: no `tests/` file in the PR. B: `tests/e2e/app-bar.e2e.mjs`, 0 `S1-` tags | A: **yes** on `site/preview-base` (`a2345ce7`, compare = ahead). B: in `ui/preview`, its own job red | B carries no verdict; A is site-only and ready |
| 2 | Inventory screens, #1185 | — (UI only) | #1197 `ui/claude-pc-inv-1` @ `1df08140` | **RETURNED, not accepted** (27 Nov 12:59Z, strict acceptance check) | web=**failure** (shared mobile login), Graphify=success | §8 UI order position 2 (after #898); bottom of the UI stack (`positions -> inv-1`) | `tests/e2e/inventory-ui.e2e.mjs`, 0 `S1-` tags | **yes** | Returned items open; web red |
| 3 | Special Offer seal + module price, #1188 | seal: #1220 `feature/resale-seal-1` @ `7505907a`; price: #1217 `feature/module-price-1` @ `2c2657c9` | #1201 `ui/claude-pc-seal` @ `ad74e9ed` (parts 1 and 3 only) | #1220 **READY TO MERGE** @ `7505907a` (28 Nov 04:27Z). #1217 **ACCEPTED carries** @ `2c2657c9` (28 Nov 12:29Z). #1201: none | #1220 server=success web=success. #1217 server=success web=success. #1201 web=**failure** (shared) | #1220 = F7 **#8 of 18**; #1217 not in the F7 order; #1201 on top of #1197 | #1220: S1-258, S1-258a/b, S1-259, S1-259a–h (15, `resale-seal.integration.test.ts`). #1217: S1-054a–d, S1-055a–d, S1-056a–h (19, `module-pricing.integration.test.ts`). #1201: S1-259 only (`seal-ui.e2e.mjs`) | #1201: **yes** | **Module price columns in the package matrix are not built** (#1201 part 2 stopped: no endpoint/field names when it was written; #1217 now exists) |
| 4 | MARKUP-2, #1144 | (markup-1 = #1203, F7 #3) | #1219 `ui/claude-pc-markup-2` @ `3e610bd6` | none | web=**failure** (shared) | §8 "delivered to finish" list; UI stack on top of `app-bar` | `tests/e2e/customer-markup.e2e.mjs`, 0 `S1-` tags | **yes** | No verdict; needs #1203 in base first |
| 5 | 2FA login screen, #1158 | (2FA server = #928, F7 #17) | #1158 `ui/claude-pc-otp-trial` @ `5f1b6018` (branch **DIRTY**) | **ACCEPTED @ `283b098b`** (27 Nov 00:01Z) — the head is 3 commits later | Graphify=success; no `server`/`web` check run at this head | Not in the F7 order; §8 UI line | `tests/e2e/otp-trial.e2e.mjs`, 0 `S1-127..129` tags | **no** (compare = diverged) | Branch dirty; accepted sha is behind the head; e-mail code (server half) still on #928 |
| 6 | ATLAS owner commands, #1193 | #1233 `feature/atlas-cmd-1` @ `7388c85a` | (none; ATLAS command surface is the operator chat) | **READY TO MERGE** (ACCEPTED; ChatGPT VERIFY OK 03:42Z) | server=success, web=success, Graphify=success | F7 **#5 of 18** | S2-A3a-T05, T08a–T08o, T09, T10a–T10e, T11a–T11c (`atlas-owner-command.integration.test.ts`, `command-text-binding.test.ts`) | n/a (server) | Only waiting for the merge train |
| 7 | Supplier + client query limits, #1194 / #1195 | #1225 `feature/query-limit-1` @ `8cb045ec`; follow-up #1266 `feature/query-limit-1b` @ `ebd6708b` (**draft**) | #1222 `ui/claude-pc-qlimit` @ `065f35b9` | #1225 **READY TO MERGE @ `147fbbac`** (28 Nov 04:27Z; head is 3 commits later). #1266: none (draft). #1222: none | #1225 web=success, server=**in_progress** at snapshot. #1266 server+web=success. #1222 web=**failure** (shared) | #1225 = F7 **#9 of 18**; #1266 not listed; #1222 on top of #1219 | #1225: S4-050, S4-050a–d, S4-051, S4-051a–e, S4-055, S4-055a/b/c (14, `supplier-query-limits.integration.test.ts`). #1222: `query-limits-ui.e2e.mjs`, 0 `S4-` tags | #1222: **yes** | Head moved past the READY sha; server run still open; UI e2e is untagged |
| 8 | ATLAS auto + feed, #1126 / #1127 | #1172 `feature/atlas-auto-1` @ `e63579f9` — **MERGED** 27 Nov 19:31Z | #1294 `ui/claude-pc-atlasauto` @ `b206cdcf` | #1294 **REJECTED @ `a12bd346`** (27 Nov 18:43Z) | #1294 web=**failure** (shared), Graphify=success | UI line: `listfilter -> atlasauto`; not in the F7 order | `tests/e2e/atlas-auto-ui.e2e.mjs`, 0 `S2-A3a` tags | **yes** | UI rejected (routes/404 note); server half already on base |
| 9 | ATLAS report files, #1121 / #1122 | #1229 `feature/atlas-export-1` @ `2319ea90` | #1142 `ui/claude-pc-atlas-export` @ `a5ab3ddd` | #1229 **ACCEPTED @ `d818ffcb`** (27 Nov 08:59Z; head moved). #1142: none | #1229 server=**in_progress**, web=**failure** on the J23 mobile audit step (observational step; same run family also hit "Artifact storage quota has been hit"). #1142 web=**failure** (shared) | Not in the F7 order; UI branch on `fin-ann` | #1229: S1-118, S1-118a–c, S1-119, S1-119a–h (14, `atlas-export.integration.test.ts`). #1142: S1-118 (`atlas-export-ui.e2e.mjs`) | #1142: **yes** | Head past the accepted sha; server run open; web red is infra (J23/artifact quota), not the feature |
| 10 | AI module per DMC + metering, #1198 | #1230 `feature/ai-pkg-meter-1` @ `9b7e81f4` | (UI = #1200 item below) | **ACCEPTED @ `8db721f6`** (28 Nov 11:29Z; head is later) | web=success, server=**in_progress** at snapshot | Not in the F7 order (accepted sha is behind the head) | 19 new tests in `ai-pkg-meter.integration.test.ts` but **0 `S2-A1`/`S2-A2` tags**; the only `S2-A1-AC02` on the branch is inherited in `ai-center.integration.test.ts` | n/a (server) | No spec-ID-tagged test for the new feature; accepted sha behind head |
| 11 | Paid Model Router, #1199 | #1234 `feature/ai-router-1` @ `05eeb772`; #1392 `feature/ai-router-2a` @ `4cc9ad41`; #1395 `feature/ai-router-2b` @ `3754f296` | (UI = #1200 item below) | #1234 **ACCEPTED @ `84e6d0a1`** (27 Nov 21:00Z); head `05eeb772` is later; ChatGPT VERIFY requested 28 Nov 10:51Z, no answer yet. #1392 **ACCEPTED carries @ `6c9b4957`** (28 Nov 05:29Z). #1395 **ACCEPTED @ `bbc0ee08`** (28 Nov 03:59Z); head `3754f296` is later | all three: server=success, web=success, Graphify=success | Not in the F7 order; stack `#1234 -> #1392 -> #1395` (branch bases), so #1234 must land first | S2-A4-AC04, S2-A4-T05, T05b–e, T06b/T06c (#1234/#1392); S2-A4-T05g–j (#1395), all in `ai-router.integration.test.ts` (+ `ai-inbound`, `ai-agents`) | n/a (server) | Stack order only; no functional gap found in the evidence above |
| 12 | AI Center settings / usage UI, #1200 | #1230 (item 10), #1234/#1392/#1395 (item 11) | #1223 `ui/claude-pc-aipkg` @ `01659fa9` | none | web=**failure** (shared), Graphify=success | §8 "delivered to finish" list; top of the UI stack (`qlimit -> aipkg`) | `tests/e2e/ai-center-grid.e2e.mjs`, `ai-center-tabs.e2e.mjs`, `ai-package-ui.e2e.mjs`, `dept-2.e2e.mjs`, `department-landing.e2e.mjs` — 0 `S2-A` tags | **yes** | No verdict; needs items 10 and 11 in base |

## Shared blockers

**B1 — one defect makes the whole UI line red.** `ui/preview` @ `5b5fe206` has `web=failure`, and
the same step fails on all eight UI PRs: **"Browser checks (login, admin pages, mobile menu)"**.
The log (`job 140740189650`, run of 2026-11-27T21:29Z, branch `ui/claude-pc-app-bar`) shows:

```
ok - wrong password shows an error
ok - desktop admin login and pages
not ok - mobile admin login and menu
locator.waitFor: Timeout 30000ms exceeded.
  - waiting for locator('#app') to be visible
    63 x locator resolved to hidden <div id="app" class="layout hidden">...
    at tests/e2e/admin-login.e2e.mjs:124:30
```

Desktop login passes; on the mobile viewport `#app` stays `hidden` after login. A PR's own e2e is
not reached. Because the UI PRs are one stack (`positions -> inv-1 -> seal -> dept-2 -> app-bar ->
markup-2 -> qlimit -> aipkg`, plus `listfilter -> atlasauto` and `fin-ann -> atlas-export`), one red
step at the bottom makes every downstream PR look red. Treat this as **one** M3 blocker, not eight.

**B2 — artifact storage quota.** The same run family logs `Failed to CreateArtifact: Artifact storage
quota has been hit` (twice), and #1229's web job fails on the observational step
`J23 mobile 375x812 audit (observational; failures expected)`. Red web on #1229 is infrastructure,
not the export feature.

**B3 — verdict sha drift.** Five server PRs carry a verdict for an older sha
(#1225 @ `147fbbac`, #1229 @ `d818ffcb`, #1230 @ `8db721f6`, #1217 @ `2c2657c9` carries, #1158
@ `283b098b`). A "READY" line is only valid at the sha it names; re-verify at the current head.

## Items that cannot make 21 Dec (facts only)

1. **#1188, module price UI (part 2)** — not built at all: #1201 states part 2 is blocked on a missing
   API contract, and #1217 (the contract) has no UI PR. Two UI tasks plus a review cycle are missing.
2. **#1127 ATLAS feed UI** — #1294 is **REJECTED**; a fix round is needed before it can reach preview.
3. **#1185 inventory UI** — #1197 is **RETURNED**; the acceptance items are open.
4. **#1144 and #1200** — both UI PRs have never had a verdict, and both sit on the same red stack (B1).
5. **#1158 2FA screen** — the branch is DIRTY and its accepted sha is behind the head; it is also off
   `ui/preview`. The e-mail OTP server half (#928) is still F7 #17 of 18.
6. **#1194 client-side limits** — S4-053/054 are still an open owner decision (#1196 §6), so only the
   supplier side (#1225) can ship for M3.

Items 6, 8 (server half), 10 and 11 are the realistic M3 deliverables: #1233 is F7 #5, #1220 is #8,
#1225 is #9, and the router stack (#1234/#1392/#1395) is green and accepted.

## What to do next (suggested, not a decision)

- Fix B1 once on the UI stack bottom (`ui/preview` or the first red branch) instead of eight times.
- Re-run the "Browser checks" step after the fix for the eight heads, so the M3 UI rows get a real CI
  signal; today their red says nothing about their own change.
- Ask Claude for the #1188 part-2 order (#1217 exists now) and for a verdict on #1219/#1223.
