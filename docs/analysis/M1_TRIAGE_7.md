# M1 merge board - every open PR named in #1196 section 3

Snapshot: 2026-11-28T15:32 UTC. Task base: `b963cab4` (F7a docs batch 6, 14:40Z). Branch cut from `39a8cb61`, the codemap refresh on top of it.

## 1. Scope and method

Section 3 of #1196 names 277 distinct `#NNN` tokens. 118 of them are open pull requests right now (330 PRs are open in the repo). Those 118 are the rows below. Merged items are struck through in the issue, so the open-PR filter drops them on its own.

- Verdict = newest issue comment whose first 400 characters contain ACCEPTED, REJECTED or HOLD. A sha in that comment decides `head` vs `old`; a verdict with no sha is `without sha`.
- VERIFY = newest comment that mentions VERIFY. `done` = verify passed, `REQ <date>` = re-verify requested, `seen <date>` = mentioned with no outcome recorded.
- CI cells = the `server` and `web` check runs on the head commit, with the workflow run id. `-` means the workflow did not run, which is normal for docs-only and `web/`-only diffs because of the path filters.
- merge = `mergeable_state` from the pull-request API at snapshot time. `+N` marks a PR stacked on open PR #N; it is clean but must merge after that parent or be retargeted.

## 2. Counts

| bucket | PRs |
|---|---|
| none - merge-ready | 36 |
| verdict on older head | 26 |
| docs, verdict without sha | 22 |
| no verdict | 8 |
| verdict without sha | 6 |
| dirty (base merge) | 6 |
| checks running | 5 |
| waiting VERIFY | 3 |
| red server CI | 2 |
| red web CI | 2 |
| red server CI (stale run, re-run) | 1 |
| docs, verdict on older head | 1 |
| **total open section-3 PRs** | **118** |

Merge state: 100 clean, 11 unstable, 6 dirty, 1 unknown.

Verdict coverage: 40 head, 34 older, 33 nosha, 11 none.

Of the 36 merge-ready PRs, 30 are code and 6 are docs. 23 more docs PRs (22 without a sha, 1 on an older head) are the docs batch: one batch-level verdict clears them.

## 3. The board

| PR | task | head | merge | server | web | last verdict | VERIFY | blocker | who acts |
|---|---|---|---|---|---|---|---|---|---|
| #217 | perf(search): memoise eligibility and fold auth queries (… | `00f2e87d` | unstable | ok 46152294310 | ok 46152294173 | ACCEPTED @0dd9881d (old) | seen 2026-11-22 | verdict on older head | ChatGPT (re-verify) |
| #233 | C2b — operator sets DMC credit limit, currency, due days … | `877111e0` | clean | ok 46151387853 | ok 46151387888 | ACCEPTED @370f7a9f (old) | seen 2026-11-20 | verdict on older head | ChatGPT (re-verify) |
| #349 | LOC1: location lookup API for search autocomplete | `dc516ff4` | clean | ok 46148354738 | ok 46148354843 | ACCEPTED @dc516ff4 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #369 | feat(tr2a): transfer contract schema 098 and pure validat… | `1b95cfb0` | clean | ok 46114783722 | ok 46114783720 | ACCEPTED @e75b5f2b (old) | done | verdict on older head | ChatGPT (re-verify) |
| #422 | feat(gl2): weekly backup restore drill with metadata, art… | `e0316a13` | clean | ok 46135703575 | - | none | - | no verdict | ChatGPT/Claude (verdict) |
| #423 | test(gl3): 100 concurrent bookings vs 5 allotments — over… | `5f84d263` | clean | ok 46126472178 | - | ACCEPTED @5f84d263 (head) | - | none - merge-ready | Codex-L (merge) |
| #436 | PRIV1: guest data retention + irreversible anonymisation … | `6b35725e` | clean | ok 46148285283 | ok 46148285281 | ACCEPTED @6b35725e (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #444 | feat(S1-212): check-in 15:00 and previous-night exception | `d47e9f23` | clean | ok 46003800244 | ok 46003800253 | ACCEPTED | - | verdict without sha | ChatGPT (sha confirm) |
| #447 | S1-210 residence country: stored apart from nationality, … | `1e387cef` | clean | ok 45973375002 | ok 45973375281 | ACCEPTED | done | verdict without sha | ChatGPT (sha confirm) |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, … | `eea210ad` | dirty | ok 45889364823 | ok 45889364819 | REJECTED @eea210ad (head) | - | dirty (base merge) | author lane |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | `d3d61029` | clean | ok 46148064428 | ok 46148064436 | ACCEPTED @d3d61029 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #470 | test(search): S1-215 first results cold and warm inside t… | `bba10748` | clean | ok 46152306681 | - | ACCEPTED @bba10748 (head) | seen 2026-11-22 | none - merge-ready | Codex-L (merge) |
| #485 | MA1: approval-only agent actions and one conversation rec… | `e3b69e71` | clean | ok 46151600959 | ok 46151600938 | ACCEPTED @e3b69e71 (head) | - | none - merge-ready | Codex-L (merge) |
| #492 | feat(crm4b): complaint mail -> booking case with triage a… | `bacd8aad` | dirty | ok 45854253304 | ok 45854253541 | none | - | dirty (base merge) | author lane |
| #660 | S1-194/S1-195: AI panel answer sources + today's EUR cost | `1d721cec` | unstable | run 46157108210 | ok 46157108199 | HOLD @c9cb1d63 (old) | done | checks running | Codex-L (merge) when green |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 … | `77c656af` | clean | ok 46148145099 | ok 46148145159 | ACCEPTED @a51d7758 (old) | seen 2026-11-27 | verdict on older head | ChatGPT (re-verify) |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line cove… | `3213f7a1` | unstable | run 46156475762 | run 46156475818 | ACCEPTED | seen 2026-11-25 | checks running | Codex-L (merge) when green |
| #686 | S1-191..S1-193: AI panel record context, tenant scope, ap… | `c1944d9e` | unstable | run 46156939004 | run 46156939014 | ACCEPTED | seen 2026-11-25 | checks running | Codex-L (merge) when green |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical threshol… | `b0ae2eac` | unstable | RED 46155780628 | ok 46155780578 | ACCEPTED | seen 2026-11-25 | red server CI | author lane (CI fix) |
| #698 | test(crm): pin S1-185/S1-187 case gaps with mutants M116-… | `03db5331` | unstable +492 | RED 46156853236 | ok 46156853267 | HOLD | done | red server CI | author lane (CI fix) |
| #710 | test(s1-030): operator to DMC credit line takeover from #… | `755fc3f3` | clean | ok 46153715153 | ok 46153715119 | ACCEPTED @45876160 (old) | seen 2026-11-26 | verdict on older head | ChatGPT (re-verify) |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV ma… | `ab9a8140` | unstable | RED 45752538222 | - | ACCEPTED @45714423 (old) | done | red server CI (stale run, re-run) | author lane (CI fix) |
| #747 | SEARCH-F1: search offers carry filter data + facets (S1-1… | `21bfa197` | dirty | ok 45957287325 | ok 45957287264 | ACCEPTED | - | dirty (base merge) | author lane |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutatio… | `5febcee2` | clean | ok 46154033058 | - | ACCEPTED @45649446 (old) | done | verdict on older head | ChatGPT (re-verify) |
| #758 | docs(agents): Claude puts a Graphify code map in every ta… | `59c865d5` | clean | - | - | none | - | no verdict | Claude (rule PR) |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read endpo… | `f07c1202` | clean | ok 46143569160 | ok 46143569159 | ACCEPTED @f07c1202 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (… | `8548788b` | clean | ok 46150691143 | ok 46150691156 | ACCEPTED @90ec20bc (old) | done | verdict on older head | ChatGPT (re-verify) |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file… | `cc8ac042` | clean | ok 46151067264 | - | ACCEPTED @9e7b8ad4 (old) | - | verdict on older head | ChatGPT (re-verify) |
| #793 | test(SEC-SWEEP-C): tenant 404 sweep for contract, import … | `a3abba97` | clean | ok 45845443594 | - | ACCEPTED | - | verdict without sha | ChatGPT (sha confirm) |
| #807 | UI-R4 (#723): AI Center tabs, compact agent cards, labell… | `1f90b1c1` | clean +778 | - | ok 46057885085 | none | - | no verdict | ChatGPT/Claude (verdict) |
| #815 | test(sec-sweep-b): tenant 404 sweep for booking, voucher … | `15a1a85f` | clean | ok 45861411289 | - | ACCEPTED | seen 2026-11-25 | verdict without sha | ChatGPT (sha confirm) |
| #818 | test(s1-001): three-panel isolation named test (#789) | `bcc27213` | clean | ok 45867627619 | - | ACCEPTED @a39becf4 (old) | seen 2026-11-25 | verdict on older head | ChatGPT (re-verify) |
| #831 | feat(search): one stay limit — 21 nights default, contrac… | `58fd3b10` | clean | ok 46107290357 | ok 46107290431 | ACCEPTED | - | verdict without sha | ChatGPT (sha confirm) |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel catal… | `4f742d48` | clean | ok 45861417624 | - | ACCEPTED @e4507c41 (old) | done | verdict on older head | ChatGPT (re-verify) |
| #846 | feat(search): machine-readable result state (ok/no_offer/… | `44b9a48e` | clean | ok 46134083049 | ok 46134083063 | ACCEPTED @f44bf089 (old) | - | verdict on older head | ChatGPT (re-verify) |
| #871 | CRM-UI-1 (#859): Commercial -> CRM pipeline, reminder rul… | `11685285` | clean | - | ok 46060662238 | ACCEPTED | - | verdict without sha | ChatGPT (sha confirm) |
| #902 | feat(agency): operator sets a DMC package and contract se… | `b6792f59` | clean | ok 46142490433 | ok 46142490409 | ACCEPTED @b6792f59 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #907 | test(sec): tenant isolation for agency, user, mail and in… | `87666089` | clean | ok 46032879683 | - | ACCEPTED @21274dd5 (old) | seen 2026-11-26 | verdict on older head | ChatGPT (re-verify) |
| #910 | CRM-HISTORY-SETTINGS: S1-184 reminder history + S1-183 DM… | `fb1bf565` | clean | ok 46113343923 | ok 46113343790 | ACCEPTED @fb1bf565 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #913 | feat(finance): collections and pay-outs post to the ledge… | `ef570bfb` | clean | ok 46146191744 | ok 46146191759 | ACCEPTED @ef570bfb (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #917 | feat(voucher-i18n): document-language voucher + proforma … | `d9b7b27e` | clean | ok 46150705032 | ok 46150705005 | ACCEPTED @56b1c6a5 (old) | - | verdict on older head | ChatGPT (re-verify) |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and d… | `b15a356d` | dirty | RED 45902291623 | ok 45902291845 | ACCEPTED @a798d67b (old) | seen 2026-11-26 | dirty (base merge) | author lane |
| #928 | feat(S1.12): e-mail OTP as a second 2FA method (S1-127/S1… | `4648ff0d` | clean | ok 46129673594 | ok 46129673607 | ACCEPTED @4648ff0d (head) | REQ 2026-11-28 | waiting VERIFY | ChatGPT (VERIFY) |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted de… | `158272ae` | clean +928 | ok 46130941234 | ok 46130941226 | ACCEPTED @2938f05d (old) | seen 2026-11-27 | verdict on older head | ChatGPT (re-verify) |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared booking … | `c4a99784` | clean +369 | ok 46117241102 | ok 46117241094 | ACCEPTED @c4a99784 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #985 | Operator department membership and per-user permission ov… | `06eb4ba8` | clean | ok 46143135342 | ok 46143135370 | ACCEPTED @06eb4ba8 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #999 | Department monitors: reservations + finance counts that o… | `58521365` | clean | ok 46149176380 | ok 46149176362 | ACCEPTED @58521365 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is … | `d15fe5ff` | clean | ok 46150274231 | ok 46150274226 | ACCEPTED @d15fe5ff (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1011 | feat(trf-ops): job lookup by booking, region list, missin… | `f7e5d554` | clean +933 | ok 46117525689 | ok 46117525680 | ACCEPTED @27f00c86 (old) | - | verdict on older head | ChatGPT (re-verify) |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared … | `da9fa468` | unstable +933 | run 46159766589 | run 46159766613 | ACCEPTED @17945feb (old) | seen 2026-11-26 | checks running | Codex-L (merge) when green |
| #1046 | OPS-DEPT-2: department gate on every remaining operator r… | `d1921e78` | clean +985 | ok 46143541844 | ok 46143541842 | ACCEPTED @d1921e78 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1058 | fix(trf-fx): report unavailable currencies instead of dro… | `a9380eea` | unstable +933 | run 46157873610 | run 46157873778 | ACCEPTED @f82ed75e (old) | - | checks running | Codex-L (merge) when green |
| #1059 | UI-TRF-1 (#905): transfer loading, search, booking, fligh… | `9b91e3bd` | clean +959 | - | ok 46057953575 | none | - | no verdict | ChatGPT/Claude (verdict) |
| #1093 | FIN-STMT-1: account statement with ledger movements, PDF … | `abed8b1a` | clean | ok 46030186051 | ok 46030186000 | ACCEPTED @3cbd5210 (old) | seen 2026-11-27 | verdict on older head | ChatGPT (re-verify) |
| #1120 | docs(spec): ATLAS — reports as PDF / Excel (S1-118/119), … | `708b8202` | clean | - | - | none | - | no verdict | Claude (spec acceptance) |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.27… | `58eaf815` | clean +933 | ok 46117417642 | ok 46117417678 | ACCEPTED @fb8f261d (old) | - | verdict on older head | ChatGPT (re-verify) |
| #1197 | UI (#1185): inventory tabs, allotment & price calendar, s… | `1df08140` | unstable +1180 | - | RED 46068625901 | none | - | red web CI | author lane (CI fix) |
| #1203 | MARKUP-1: agency customer markup % on quote and booking (… | `89e1a91a` | clean | ok 46147745248 | ok 46147745277 | ACCEPTED @89e1a91a (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1216 | SITE (#1214 A): fixes on the current base site, apply pan… | `1507f68c` | clean | - | - | ACCEPTED @1507f68c (head) | - | none - merge-ready | Codex-L (merge) |
| #1217 | feat(s1.6): module pricing on the F2 matrix (S1-054/055/0… | `2c2657c9` | clean | ok 46142578365 | ok 46142578611 | ACCEPTED @2c2657c9 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1220 | RESALE-SEAL-1: DMC sub-agency resale chain + Special Offe… | `cf09639e` | clean | ok 46147780347 | ok 46147780321 | ACCEPTED @7505907a (old) | done | verdict on older head | ChatGPT (re-verify) |
| #1221 | TOUR-1 (1/2): tour product loading — red spec + migration… | `7467fffd` | clean | ok 46142836346 | ok 46142836426 | ACCEPTED @7467fffd (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1225 | feat(S4.15): supplier query limits, operator limits API a… | `8cb045ec` | clean | ok 46146166041 | ok 46146166074 | ACCEPTED @147fbbac (old) | - | verdict on older head | ChatGPT (re-verify) |
| #1229 | feat(ai): ATLAS-EXPORT-1 — the assistant sends reports as… | `2319ea90` | clean | ok 46146607145 | ok 46146607195 | ACCEPTED @d818ffcb (old) | done | verdict on older head | ChatGPT (re-verify) |
| #1230 | AI-PKG-METER-1: per-DMC AI package, usage meter and 80/10… | `9b7e81f4` | clean | ok 46146445137 | ok 46146445146 | ACCEPTED @9b7e81f4 (head) | REQ 2026-11-28 | waiting VERIFY | ChatGPT (VERIFY) |
| #1233 | feat(atlas): owner command = approval — close DMC for sal… | `7388c85a` | clean | ok 46102826081 | ok 46102826253 | ACCEPTED @7388c85a (head) | done | none - merge-ready | Codex-L (merge) |
| #1234 | feat(ai): S2 A4 paid provider router + operator provider … | `d03c7de5` | clean | ok 46147762308 | ok 46147762205 | ACCEPTED @84e6d0a1 (old) | done | verdict on older head | ChatGPT (re-verify) |
| #1235 | feat(atlas): K2 setAllotment on the owner-assistant path … | `1740b358` | clean +1233 | ok 46146794705 | ok 46146794665 | ACCEPTED @1740b358 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1241 | feat(tour-ops): TOUR-OPS-1 — tour board, guide/vehicle/dr… | `17f1b7ec` | clean +1221 | ok 46143683253 | ok 46143683246 | ACCEPTED @17f1b7ec (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1261 | feat(site-apply): public application endpoint + operator … | `00bfb40e` | unstable | ok 46155690428 | RED 46155690436 | ACCEPTED @ad5d93cf (old) | done | red web CI | author lane (CI fix) |
| #1273 | TOUR-OPS-2 (#1240): guide voucher sale + guide cash, audi… | `8181a91b` | clean +1241 | ok 46143769798 | ok 46143769861 | REJECTED @f4412b33 (old) | REQ 2026-11-27 | verdict on older head | ChatGPT (re-verify) |
| #1274 | PROD-PERM-1: product writes need can_load_products (sub-a… | `d493b9c2` | clean | ok 46145220038 | ok 46145220071 | ACCEPTED @d493b9c2 (head) | done | none - merge-ready | Codex-L (merge) |
| #1316 | LIST-FILTER-API-2 (#1287): server filters for finance, CR… | `fb52919e` | dirty +1343 | ok 46138556691 | ok 46138556656 | none | seen 2026-11-28 | dirty (base merge) | author lane |
| #1329 | docs(analysis): TOUR_MINOR_UNITS - tour sale and cancel f… | `65d21f28` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1335 | docs(qa): PREVIEW-QA-2 - app + site preview without login… | `f85678a3` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1336 | feat(assist-tenant): DMC and sub-agency personal assistan… | `950554e9` | clean | ok 46149577176 | ok 46149577281 | ACCEPTED @950554e9 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1337 | docs(pilot): M4 pilot rerun run sheet — order, roles, blo… | `c84dd3f0` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1338 | docs(analysis): S4-053/054 client query limits — V1 vs V2… | `9b9552b6` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1343 | feat(list): server paging + filters for reservations, hot… | `24794697` | clean | ok 46144139658 | ok 46144139821 | ACCEPTED @24794697 (head) | REQ 2026-11-28 | waiting VERIFY | ChatGPT (VERIFY) |
| #1344 | docs(pilot): tour pilot data set for S236-S250 and TOUR-1… | `d83271ad` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1345 | docs(qa): site dead-anchor, robots.txt and sitemap fix sh… | `2da2a12a` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1346 | docs(guides): tour pilot chapter TR/EN (S1.29) | `67b10e33` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1350 | docs(assist): DMC and sub-agency assistant case table, qu… | `23e37e45` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1351 | docs(analysis): M1 merge-list triage 5 — 51 open PRs, sta… | `7a3b1283` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1352 | docs(qa): PREVIEW-QA-3 — SITE-R2 site preview re-run (10 … | `27a57e45` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1357 | docs(analysis): worked ledger cases for the V1 transfer s… | `ccd3d640` | clean | - | - | ACCEPTED @ccd3d640 (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1358 | docs(list-filter): re-measure S1-111 list-filter cases at… | `bb6c0be8` | clean | - | - | ACCEPTED @bb6c0be8 (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1359 | S1-347e: flagged sub-agency reads what it loaded (stacked… | `981683f2` | clean +1274 | ok 46127821547 | ok 46127821516 | ACCEPTED @7780e9c2 (old) | REQ 2026-11-28 | verdict on older head | ChatGPT (re-verify) |
| #1360 | docs(perf): p95 vs runner-pool load over last 30 server r… | `f77c7ca2` | clean | - | - | ACCEPTED @f77c7ca2 (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1366 | docs(ai): S2 A4 model router worked cases at #1234 head 8… | `a65b7ae3` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1367 | docs(perm): read-side permission cases S1-347e..g (#1364) | `4b852369` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1368 | docs(atlas): findRecord kind/column map and secret-materi… | `cf20fffe` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1374 | docs: ATLAS owner-command case table for the seven open #… | `c87aa0d1` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1376 | docs: SEARCH-PERF golden price hand-check (#1372) | `15a6971a` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1379 | docs: quota-gates cases — daily tenant quota (#1336) vs m… | `5eb99490` | clean | - | - | ACCEPTED @5eb99490 (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1380 | docs: merge-tree map of #1128 and #1011 onto feature/trf-… | `352a89d7` | clean | - | - | ACCEPTED @352a89d7 (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1385 | docs(m2): per-item M2 status at base 1d24a985 | `a3da49c7` | clean | - | - | none | - | no verdict | ChatGPT/Claude (verdict) |
| #1386 | docs: DOCS_BATCH_PLAN_2 - remaining docs-only PRs in orde… | `cfa4d878` | clean | - | - | none | - | no verdict | ChatGPT/Claude (verdict) |
| #1387 | fix(perm): flagged sub-agency publish targets + active-ma… | `2e5ec490` | clean +1359 | ok 46127872296 | ok 46127872244 | ACCEPTED @047a5cf4 (old) | seen 2026-11-28 | verdict on older head | ChatGPT (re-verify) |
| #1392 | feat(ai): queue a run with no eligible provider and alert… | `4cc9ad41` | dirty +1234 | ok 46135680002 | ok 46135679986 | ACCEPTED @6c9b4957 (old) | seen 2026-11-28 | dirty (base merge) | author lane |
| #1393 | fix(assist): tenant runs honor the DMC monthly AI package… | `be502c16` | clean | ok 46131667195 | ok 46131667197 | ACCEPTED @e03f10e3 (old) | done | verdict on older head | ChatGPT (re-verify) |
| #1395 | feat(ai-router): enforce provider data classes (S2 A4 AC0… | `3754f296` | clean +1392 | ok 46135692950 | ok 46135692948 | ACCEPTED @bbc0ee08 (old) | done | verdict on older head | ChatGPT (re-verify) |
| #1401 | fix(ai): owner-only approvals are owner-decided both ways… | `722f006c` | clean | ok 46142961476 | ok 46142961513 | ACCEPTED @722f006c (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1407 | AI meter + router: one addUsage callNo/provider join (#14… | `dff8dc21` | clean | ok 46140253712 | ok 46140253699 | ACCEPTED @dff8dc21 (head) | seen 2026-11-28 | none - merge-ready | Codex-L (merge) |
| #1410 | ci: ci3-baseline merge resolver (CI3-T7..T7d) — #1406 | `f066d66b` | unknown | ok 46132991783 | - | ACCEPTED @f066d66b (head) | done | none - merge-ready | Codex-L (merge) |
| #1413 | docs(spec): S2 A3b — ATLAS manages department AIs; each A… | `d463a7fe` | clean | - | - | none | - | no verdict | Claude (spec acceptance) |
| #1414 | fix(search): price flex date options through the one offe… | `ed7d437b` | clean | ok 46141308432 | ok 46141308388 | ACCEPTED @ed7d437b (head) | done | none - merge-ready | Codex-L (merge) |
| #1415 | Site (#1411): SITE-HERO-1 hero, Partnerimiz Olun, removals | `2a4ec582` | clean | - | - | ACCEPTED @2a4ec582 (head) | - | none - merge-ready | Codex-L (merge) |
| #1419 | docs(analysis): operator department read-gate case table … | `3d8d0634` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1420 | docs: AI data-class map per agent (S2-A4-AC03, PR #1395) | `73e1f980` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1421 | docs(analysis): M1 PR triage #6 - all 329 open PRs at bas… | `781f7c4c` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1434 | docs(analysis): M2 item board - PR, head, gates and missi… | `45518f8b` | clean | - | - | ACCEPTED @45518f8b (head) | - | none - merge-ready | Codex-L (merge) docs |
| #1435 | docs(qa): PREVIEW_QA_3_HERO - hero preview serves SITE-R2… | `76dd199f` | clean | - | - | ACCEPTED @0912671b (old) | - | docs, verdict on older head | Codex-L (docs batch) |
| #1442 | docs(analysis): SEARCH-GAP-2 — ten §4 rows re-mapped to c… | `8881c8be` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1443 | docs(i18n): SEARCH-STATES-I18N - TR/EN/AR/RU for the thre… | `3881a714` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1444 | feat(geo-1): hotel coordinates, map-area and distance sea… | `0dc0448f` | clean | ok 46154789334 | ok 46154789331 | ACCEPTED @0dc0448f (head) | - | none - merge-ready | Codex-L (merge) |
| #1450 | docs(i18n): GEO-MAP-I18N - map / distance search strings … | `f7df9728` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |
| #1451 | docs(search): SEARCH-CARD-CASES - result card acceptance … | `cb79bee5` | clean | - | - | ACCEPTED | - | docs, verdict without sha | Codex-L (docs batch) |

## 4. READY list (merge order)

Order follows section 3 first, then PR number. F7 rules apply: one code merge per green base run, docs-only PRs in batches of 10.

### 4.1 Clean cut - 15 PRs

Verdict at head, no VERIFY outstanding, clean merge state.

```
#1410 -> #1414 -> #485 -> #1233 -> #1274 -> #423 -> #1216 -> #1444 -> #1434 -> #1357 -> #1358 -> #1360 -> #1379 -> #1380 -> #1415
```

### 4.2 Verdict at head, VERIFY mention without an outcome - 21 PRs

The data says ready, but a VERIFY word appears with no pass or fail recorded. Confirm with ChatGPT before merging; do not treat these as risk-free.

```
#1203 -> #1336 -> #913 -> #902 -> #910 -> #772 -> #1401 -> #933 -> #1221 -> #349 -> #985 -> #1046 -> #1217 -> #1235 -> #1407 -> #436 -> #469 -> #470 -> #999 -> #1001 -> #1241
```

### 4.3 Order constraints inside the ready set

#928 before #932, #1233 before #1235, #1274 before #1359 before #1387, #1234 before #1392 before #1395, #369 before #933, #985 before #1046, #1343 before #1316.

## 5. Dirty list - author base merge, not the merger

- #465 `eea210ad` feat(crm4a): booking cases — stage flow, SLA escalation, identity… - base merge into the PR branch, then re-check CI at the new head
- #492 `bacd8aad` feat(crm4b): complaint mail -> booking case with triage and idemp… - base merge into the PR branch, then re-check CI at the new head
- #747 `21bfa197` SEARCH-F1: search offers carry filter data + facets (S1-170 succe… - base merge into the PR branch, then re-check CI at the new head
- #926 `b15a356d` test+feat(crm): customer 360 turnover, look-to-book and drop aler… - base merge into the PR branch, then re-check CI at the new head
- #1316 `fb52919e` LIST-FILTER-API-2 (#1287): server filters for finance, CRM, agenc… - base merge into the PR branch, then re-check CI at the new head
- #1392 `4cc9ad41` feat(ai): queue a run with no eligible provider and alert the ope… - base merge into the PR branch, then re-check CI at the new head

## 6. Red list - author CI fix

- #690 `b0ae2eac` S1-204..S1-206: MA2 owner loss warning, critical threshold alerts… - red check on the head commit
- #698 `03db5331` test(crm): pin S1-185/S1-187 case gaps with mutants M116-M119 - red check on the head commit
- #713 `ab9a8140` test(privacy): S1-070 marketplace privacy + S1-073 CSV masking gu… - red check on the head commit
- #926 `b15a356d` test+feat(crm): customer 360 turnover, look-to-book and drop aler… - red check on the head commit
- #1197 `1df08140` UI (#1185): inventory tabs, allotment & price calendar, stop-sale… - red check on the head commit
- #1261 `00bfb40e` feat(site-apply): public application endpoint + operator applicat… - red check on the head commit

## 7. Checks running at snapshot time

- #660 `1d721cec` S1-194/S1-195: AI panel answer sources + today's EUR cost - re-read state before merging
- #676 `3213f7a1` S1-030..S1-035 credit chain: the DMC's operator line covers its s… - re-read state before merging
- #686 `c1944d9e` S1-191..S1-193: AI panel record context, tenant scope, approval-o… - re-read state before merging
- #1019 `da9fa468` TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal,… - re-read state before merging
- #1058 `a9380eea` fix(trf-fx): report unavailable currencies instead of dropping tr… - re-read state before merging

## 8. Stacks

| parent (merge first) | children |
|---|---|
| #492 | #698 |
| #778 | #807 |
| #928 | #932 |
| #369 | #933 |
| #933 | #1011 #1019 #1058 #1128 |
| #985 | #1046 |
| #959 | #1059 |
| #1180 | #1197 |
| #1233 | #1235 |
| #1221 | #1241 |
| #1241 | #1273 |
| #1343 | #1316 |
| #1274 | #1359 |
| #1359 | #1387 |
| #1234 | #1392 |
| #1392 | #1395 |

## 9. What this means for M1 (Mon 7 Dec)

- 15 PRs can merge now with no work from anyone but the merger: 9 code, 6 docs. Add the 21 VERIFY-pending rows once confirmed and the total is 36.
- Next biggest bucket: 26 PRs whose verdict was written on an older head. Their diff moved after the verdict, mostly by base merges. That is one ChatGPT re-verify pass, not new code.
- 8 PRs need a first verdict and 6 need the sha of an existing one. Both are review throughput.
- Only 11 PRs are red or dirty: #465, #492, #690, #698, #713, #747, #926, #1197, #1261, #1316, #1392. All of it is author-lane work.
- Section 3 holds 118 open PRs while the repo has 330. The other 212 are outside the V1 merge list; they need a new section-3 line before anyone merges them.

