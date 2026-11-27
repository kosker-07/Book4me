# AI-PKG-CASES — S2 A1 / A2 worked cases, quota alert strings and pilot scenarios

Task: #1232 (SERHAT, docs-only). Supports #1198 AI-PKG-METER-1 (PR **#1230**) and #1200 UI-AI-PKG.
Base: `claude/clever-thompson-awnwcc` @ `ae098cda`. Docs-only: no `server/`, `web/` or spec change.

## 0. What was measured, and where

| Fact | Where it lives |
| --- | --- |
| Spec §S2 A1 (heading `:18`), A2 (heading `:35`) | `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` at base |
| Package table, usage ledger, alert table | `server/migrations/170_ai_packages.sql` on PR #1230 (not base) |
| Package rules, thresholds, gates | `server/ai/package.ts` on PR #1230 @ `f5d1f13d` |
| Operator + DMC routes | `server/ai/package-routes.ts` on PR #1230 |
| Quota stop inside a run | `server/ai/runtime.ts`, `server/ai/agents/{runner,4desk,4scout}.ts` on PR #1230 |
| Alert delivery | `server/ai/owner-notify.ts` on PR #1230 |
| Spec test ids | `S2-A1-T01..T05`, `S2-A1-M01`, `S2-A2-T01..T06`, `S2-A2-M01` (spec `:33`, `:49`) |
| Implemented tests | `tests/server/ai-pkg-meter.integration.test.ts` (13 tests) on PR #1230 |

None of this code is on base. Every line number below is against PR #1230 head `f5d1f13d`.

## 1. Worked cases

Legend: **PASS** = code + test already prove the row; **PARTIAL** = code exists but one half is missing;
**GAP** = rule is stored but nothing enforces it; **NOT-BUILT** = no code on any branch.

| # | Role | Input | Expected result | Spec | Status |
| --- | --- | --- | --- | --- | --- |
| C01 | operator (`system_admin`) | `PUT /api/operator/ai/dmcs/:id` with `{enabled:true, monthlyQuota:1000000, maxTier:"standard", price:{amount:250,currency:"EUR"}}` | 200, row returned with `usedPct`; audit row `update ai_package` written | S2-A1-AC02, `:29`; audit at `package-routes.ts:39` | PASS (S2-A2-T06 covers the audit read path) |
| C02 | operator | same `PUT` with `monthlyQuota: -1` or `maxTier:"ultra"` | 400 `INVALID_AI_SETTING`, nothing written | S2-A1-AC02 | PASS — `validateAiPackageInput` `package.ts:59-84`, `AI_TIERS` `:8` |
| C03 | operator | `PUT` on an operator-owned agency (`is_platform_owner`) or a foreign id | 404 `NOT_FOUND` | S2-A1-AC01 (no leak of existence) | PASS — `package-routes.ts:31-37` filters `type IN ('master','sub')` |
| C04 | DMC `master_agency` | `PUT /api/operator/ai/dmcs/:ownId` with a lower price | 404 `NOT_FOUND` (not 403); no row changes | S2-A1-AC03, `:30` | PASS — `operator()` gate `package-routes.ts:15`, `:28` |
| C05 | DMC `sub_agency` | `GET /api/operator/ai/usage?agencyId=<other DMC>` | 404; no cross-tenant rows | S2-A1-AC03 (tenant isolation) | PASS |
| C06 | DMC `master_agency`, AI enabled | `GET /api/agency/ai/usage` | quota, `usedPct`, billable total, per-agent rows **without** `costEur` | S2-A2-AC04, `:47` | PASS — projection `package-routes.ts:61-65` drops cost |
| C07 | DMC, AI off (no `ai_packages` row or `enabled=false`) | `GET /api/agency/ai/usage` | 404 `NOT_FOUND`; booking/voucher/document routes untouched | S2-A1-AC01, `:28` | PASS for this route — `package-routes.ts:56-58` |
| C08 | DMC, AI off | any **AI run** for that tenant (agent route) | run must not start | S2-A1-AC01 | **GAP** — the run path reads only `quotaExceededForTenant` (`runner.ts:46`, `4desk.ts:78`, `4scout.ts:73`); `enabled` is read nowhere except the usage route. A switched-off DMC can still run an agent while its quota allows |
| C09 | DMC | agent not in `allowedAgents` | run refused | S2-A1 requirement `:19` ("yetkili agent kapsamı") | **GAP** — `allowed_agents` is stored and validated (`package.ts:66-67`) but read by no run path (`git grep allowedAgents` hits only `package.ts`) |
| C10 | DMC with `maxTier:"economy"` | run that the router would send to `standard` | must be capped at `economy` | S2-A1 requirement `:19` ("maksimum model kademesi") | **GAP** — `max_tier` is stored/validated only; `git grep maxTier` outside `package.ts` = 0 hits, so no cap is applied |
| C11 | any tenant | quota 1 000, used 799 tokens | `usedPct` = 79.9, **no** alert row | S2-A2-AC03, `:46` | PASS — `usedPct` `package.ts:127-133`, `QUOTA_THRESHOLDS=[80,100]` `:10` |
| C12 | any tenant | used reaches 80 % | one `ai_quota_alerts` row `threshold=80` for the month; a platform-owner notification | S2-A2-T04 | PASS on the row and the notification; see C15 for the delivery channel |
| C13 | any tenant | next call in the same month after 80 % | no second 80 % alert | S2-A2-AC03 ("yinelenen bildirim önlenir") | PASS — PK `(agency_id, threshold, period)` + `ON CONFLICT DO NOTHING` `package.ts:139-141` |
| C14 | any tenant | used reaches 100 % | `quota_exceeded` run status, no further provider call, booking still works | S2-A2-AC03, S2-A2-T05 | PASS — `runtime.ts:30-36` (pre-flight) and `:58` (after each call) |
| C15 | platform owner | 80 % reached, `OWNER_EMAIL` unset | alert stored, `channel` chosen by `notify_rules`; nothing sent | S2-A2-AC03 | PARTIAL — no e-mail when `OWNER_EMAIL` is empty (`owner-notify.ts:36-40`), and the summary is hard-coded English `AI package quota at 80% for agency <uuid>` (`package.ts:146`). The **DMC itself is never notified**: there is no DMC-facing row, mail or in-app item, and no route reads `ai_quota_alerts` |
| C16 | DMC admin | month roll-over (1st of the next month) | usage counts restart at zero; both alerts may fire again | S2-A2 requirement `:46` | PASS by construction — `date_trunc('month', now())` `package.ts:122`, period key `to_char(now(),'YYYY-MM')` `:114`; **untested** (no roll-over test in the 13) |
| C17 | sub-agency run | same DMC's package | usage must meter to the DMC that pays | S2-A2-AC01, `:44` | **GAP** — `meterAgencyId` returns `tenantId` itself (`package.ts:109-112`), so a `sub_agency` tenant meters under the sub's own `ai_packages` row, not the parent DMC's. The sub view is then empty (no row → `usedPct` null) while the DMC's quota looks unused |
| C18 | DMC admin | two reads of the same run (retry/webhook) | one `ai_usage_records` row | S2-A2-AC02 / T03 | PASS — `idempotency_key` UNIQUE `170:29`, `recordAiUsage` returns `duplicate` |
| C19 | operator | `GET /api/operator/ai/usage?agencyId=…&from=…&to=…` | provider cost `costEur` visible to the operator only | S2-A2-AC04 | PASS — `listAiUsage` `package.ts:210`, cost is in the operator projection only |
| C20 | operator | `GET /api/operator/ai/dmcs` | every master/sub agency with `enabled`, quota, tier, price and live `usedPct` | S2-A1-AC02 | PASS — `listAiPackages` `package.ts:236-250` |
| C21 | operator | package price | price comes from the row, never from code | S2-A1-AC02 (`fiyatlar hard-code değildir`) | PASS — `price_amount`/`price_currency` `170:10-11`; `aiCostEur` remains the provider-cost helper, not the sale price |
| C22 | DMC | request a free model or a BYOK key | refused | S2-A1-AC04, `:31` | PASS by absence — `validateAiPackageInput` accepts exactly six keys `package.ts:62`, so a `byok` field is a 400 |
| C23 | DMC admin UI | 80 % / 100 % banner in the DMC panel | visible in the panel, localized | S2-A2-AC03 + §2 below | NOT-BUILT — UI task #1200; no `ai.pkg.*` key exists at base (`grep -c '"ai\.pkg' web/i18n.js` = 0) |
| C24 | operator AI Center | quota alert list | list of alerts per DMC and month | S2-A2-AC03 | NOT-BUILT — `ai_quota_alerts` is written and never selected by a route |

Result: 15 PASS, 1 PASS-by-construction but untested (C16), 1 PARTIAL, 4 GAP, 2 NOT-BUILT = 23 rows. The four GAP rows are all
one class: the package *record* is complete, but `enabled`, `allowedAgents`, `maxTier` and the sub-agency
parent are never read by the run path.

## 2. Alert texts (80 % and 100 %), TR / EN / AR / RU

Six new keys. `web/i18n.js` has 0 keys under `ai.pkg.` at base; it has 176 `ai.*` keys, and the
`ai.assistant.*` family (#684) is the nearest precedent for naming. `t()` is a flat map with no
interpolation helper, so the caller substitutes `{pct}` and `{quota}`.

| key | TR | EN | AR | RU |
| --- | --- | --- | --- | --- |
| `ai.pkg.alert80.title` | AI kotası %80 doldu | AI quota at 80% | تم استهلاك 80% من حصة الذكاء الاصطناعي | Израсходовано 80% квоты ИИ |
| `ai.pkg.alert80.body` | Bu ay AI kotanızın %80'i kullanıldı ({used} / {quota} token). Kalan kullanım bitince AI çağrıları durur; rezervasyonlar etkilenmez. | 80% of this month's AI quota is used ({used} / {quota} tokens). AI calls stop when it runs out; bookings are not affected. | تم استخدام 80% من حصة هذا الشهر ({used} / {quota} رمز). تتوقف مكالمات الذكاء الاصطناعي عند نفاد الحصة، ولا تتأثر الحجوزات. | Использовано 80% квоты этого месяца ({used} / {quota} токенов). Вызовы ИИ прекратятся при исчерпании квоты; бронирования не затрагиваются. |
| `ai.pkg.alert100.title` | AI kotası doldu | AI quota reached | تم استهلاك حصة الذكاء الاصطناعي بالكامل | Квота ИИ исчерпана |
| `ai.pkg.alert100.body` | Bu ayki AI kotanız doldu; AI çağrıları durduruldu. Rezervasyon, voucher ve belgeler çalışmaya devam eder. | This month's AI quota is spent; AI calls have stopped. Bookings, vouchers and documents keep working. | نفدت حصة هذا الشهر وتوقفت مكالمات الذكاء الاصطناعي. تستمر الحجوزات والقسائم والمستندات في العمل. | Квота этого месяца исчерпана, вызовы ИИ остановлены. Бронирования, ваучеры и документы продолжают работать. |
| `ai.pkg.alert.mailSubject` | BED4BOOK AI kota uyarısı — %{pct} | BED4BOOK AI quota alert — {pct}% | تنبيه حصة الذكاء الاصطناعي — {pct}% | Оповещение о квоте ИИ — {pct}% |
| `ai.pkg.alert.mailBody` | {agencyName} için AI kotası %{pct} seviyesinde ({used} / {quota} token). | {agencyName}: AI quota at {pct}% ({used} / {quota} tokens). | {agencyName}: حصة الذكاء الاصطناعي عند {pct}% ({used} / {quota} رمز). | {agencyName}: квота ИИ на уровне {pct}% ({used} / {quota} токенов). |

Rules the strings follow:

- No provider name, no cost, no margin: the DMC view must not learn platform cost (S2-A2-AC04).
- `{agencyName}` is the DMC name, never a bare UUID. Today's owner mail prints
  `AI package quota at 80% for agency 8f3c…` (`package.ts:146`), which is unreadable and untranslated.
- The 100 % text must say that bookings continue; that sentence is the acceptance sentence of
  S2-A2-AC03 and is also what stops a support call.
- Arabic needs `dir="rtl"` on the container and Latin numerals may stay for token counts. Russian needs
  the genitive after "квота" (`квоты`), not the nominative.
- `ai.pkg.alert.mailSubject`/`mailBody` are for the owner-notify path, which is English-only today
  (`owner-notify.ts:37` hard-codes `subject:"BED4BOOK alert"`). Localizing it means passing a locale
  into that module — a `server/` change, so it is filed here, not implemented.

## 3. Pilot scenarios (S221–S228)

Next free block after S211–S220 (`docs/pilot/PILOT_TOUR_SCENARIOS.md`, PR #1254). Format follows
`docs/pilot/PILOT_BOOK_SCENARIOS.md` (#974): amac / on kosul / adimlar / beklenen / spec / durum.

| ID | Goal | Precondition | Steps | Expected | Spec | Status |
| --- | --- | --- | --- | --- | --- | --- |
| S221 | AI off hides AI from the DMC | one DMC with `enabled=false` | log in as that DMC, open AI Center, call `GET /api/agency/ai/usage` | usage 404; no AI panel entry; booking list still works | S2-A1-AC01 | READY after #1230 + #1200 |
| S222 | Operator assigns a package | operator session | `PUT /api/operator/ai/dmcs/:id` with quota 20 000, tier standard, price 250 EUR | 200; row shows `usedPct`; audit entry `update ai_package` | S2-A1-AC02 | READY after #1230 |
| S223 | DMC cannot change its own package | DMC session | call the operator `PUT` with its own id and a lower price | 404; no row change | S2-A1-AC03 | READY after #1230 |
| S224 | 80 % alert | quota 1 000, usage at 799 tokens | run one small agent call | `ai_quota_alerts` gets `threshold=80`; DMC panel shows the 80 % banner; no second alert on the next call | S2-A2-T04 | PARTIAL — DMC banner needs #1200; owner mail needs `OWNER_EMAIL` |
| S225 | 100 % hard stop | quota reached | run an agent call, then open a booking | run status `quota_exceeded`, no provider call; booking create still 201 | S2-A2-T05 | READY after #1230 |
| S226 | Month roll-over | alerts fired last month | shift `created_at` back one month, run a call | usage restarts near zero, 80 % may fire again | S2-A2 (`:46`) | PARTIAL — no roll-over test; needs a DB fixture |
| S227 | Sub-agency meters to its DMC | DMC with a sub-agency, AI on for both | run an agent call as the sub-agency | token usage counted on the DMC's quota | S2-A2-AC01 | BLOCKED — `meterAgencyId` uses the caller tenant (C17) |
| S228 | Cost stays operator-only | package in use | DMC `GET /api/agency/ai/usage` vs operator `GET /api/operator/ai/usage` | DMC payload has no `costEur`; operator payload has it | S2-A2-AC04 | READY after #1230 |

Pilot verdict: 5 READY, 2 PARTIAL, 1 BLOCKED. S224 and S228 need the UI task #1200 to be observable by a
tester; both API halves are provable today on PR #1230.

## 4. Open items for the code lane

| # | Item | Owner lane |
| --- | --- | --- |
| A | `enabled=false` does not stop a tenant agent run (C08) | AI-PKG-METER-1 follow-up |
| B | `allowedAgents` and `maxTier` are stored, never enforced (C09, C10) | AI-PKG-METER-1 follow-up |
| C | sub-agency usage meters under the sub, not its DMC (C17) | AI-PKG-METER-1 follow-up |
| D | the DMC is never told about its own 80/100 % alert; only the platform owner is (C15) | #1200 + notify |
| E | alert mail subject/body are English-only with a UUID (C15) | notify module |
| F | no roll-over test and no operator alert list (C16, C24) | #1230 test gap, #1200 UI |

No `server/`, `web/` or spec edit was made for any of these; they are listed so the code lane can scope
them.
